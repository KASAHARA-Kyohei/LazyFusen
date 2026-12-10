use encoding_rs::SHIFT_JIS;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::time::Instant;
use tempfile::NamedTempFile;

pub const MAX_FILE_BYTES: u64 = 32 * 1024 * 1024;

#[derive(Debug, Serialize)]
pub struct FileError {
    pub kind: &'static str,
    pub message: String,
    pub revision: Option<String>,
}

impl FileError {
    pub fn new(kind: &'static str, message: impl Into<String>) -> Self {
        Self {
            kind,
            message: message.into(),
            revision: None,
        }
    }
}

impl From<io::Error> for FileError {
    fn from(error: io::Error) -> Self {
        let kind = match error.kind() {
            io::ErrorKind::NotFound => "missing",
            io::ErrorKind::NotADirectory => "not-directory",
            io::ErrorKind::AlreadyExists => "exists",
            _ => "io",
        };
        Self::new(kind, error.to_string())
    }
}

pub type FileResult<T> = Result<T, FileError>;

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum Encoding {
    Utf8,
    Utf8Bom,
    Cp932,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Ending {
    Lf,
    Crlf,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
pub struct Format {
    pub encoding: Encoding,
    pub ending: Ending,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Opened {
    pub path: PathBuf,
    pub text: String,
    pub format: Format,
    pub revision: String,
    pub elapsed_ms: f64,
    pub bytes: u64,
}

pub fn resolved_path(path: &Path) -> FileResult<PathBuf> {
    match fs::canonicalize(path) {
        Ok(path) => Ok(display_path(path)),
        Err(error) if error.kind() == io::ErrorKind::NotFound => {
            if fs::symlink_metadata(path).is_ok() {
                return Err(FileError::new(
                    "invalid",
                    "リンク先のないパスは操作できません",
                ));
            }
            let parent = path
                .parent()
                .ok_or_else(|| FileError::new("invalid", "親フォルダがありません"))?;
            let name = path
                .file_name()
                .ok_or_else(|| FileError::new("invalid", "ファイル名がありません"))?;
            Ok(display_path(fs::canonicalize(parent)?).join(name))
        }
        Err(error) => Err(error.into()),
    }
}

#[cfg(windows)]
fn display_path(path: PathBuf) -> PathBuf {
    let path_str = path.to_string_lossy();
    if let Some(rest) = path_str.strip_prefix(r"\\?\UNC\") {
        return PathBuf::from(format!(r"\\{rest}"));
    }
    // Keep the verbatim prefix on long paths, which need it on some Windows systems.
    if path_str.len() < 248 {
        if let Some(rest) = path_str.strip_prefix(r"\\?\") {
            return PathBuf::from(rest);
        }
    }
    path
}

#[cfg(not(windows))]
fn display_path(path: PathBuf) -> PathBuf {
    path
}

pub fn read_bytes(path: &Path, limit: u64) -> FileResult<Vec<u8>> {
    let meta = fs::metadata(path)?;
    if !meta.is_file() {
        return Err(FileError::new(
            "invalid",
            "通常のファイルを選択してください",
        ));
    }
    if meta.len() > limit {
        return Err(FileError::new(
            "large",
            format!(
                "ファイルサイズが上限（{} MiB）を超えています",
                limit / 1024 / 1024
            ),
        ));
    }
    let mut bytes = Vec::with_capacity(meta.len() as usize);
    File::open(path)?.take(limit + 1).read_to_end(&mut bytes)?;
    if bytes.len() as u64 > limit {
        return Err(FileError::new(
            "large",
            "読み込み中にファイルサイズが上限を超えました",
        ));
    }
    Ok(bytes)
}

pub fn decode(bytes: &[u8]) -> FileResult<(String, Format)> {
    let (text, encoding) = if let Some(body) = bytes.strip_prefix(&[0xef, 0xbb, 0xbf]) {
        (
            std::str::from_utf8(body)
                .map_err(|_| {
                    FileError::new("encoding", "UTF-8 BOM付きファイルに無効な文字があります")
                })?
                .into(),
            Encoding::Utf8Bom,
        )
    } else if let Ok(text) = std::str::from_utf8(bytes) {
        (text.into(), Encoding::Utf8)
    } else {
        let text = SHIFT_JIS
            .decode_without_bom_handling_and_without_replacement(bytes)
            .ok_or_else(|| FileError::new("encoding", "UTF-8またはCP932として読み込めません"))?;
        (text, Encoding::Cp932)
    };
    if text
        .chars()
        .any(|c| matches!(c, '\0' | '\u{1}'..='\u{8}' | '\u{e}'..='\u{1b}'))
    {
        return Err(FileError::new("binary", "バイナリファイルは開けません"));
    }
    let crlf = text
        .as_bytes()
        .windows(2)
        .filter(|pair| *pair == b"\r\n")
        .count();
    let lf = text.bytes().filter(|byte| *byte == b'\n').count() - crlf;
    let ending = if crlf > lf { Ending::Crlf } else { Ending::Lf };
    let text = if text.contains('\r') {
        text.replace("\r\n", "\n").replace('\r', "\n")
    } else {
        text.into_owned()
    };
    Ok((text, Format { encoding, ending }))
}

fn encode(text: &str, format: Format) -> FileResult<Vec<u8>> {
    let crlf;
    let text = if format.ending == Ending::Crlf {
        crlf = text.replace('\n', "\r\n");
        &crlf
    } else {
        text
    };
    match format.encoding {
        Encoding::Utf8 => Ok(text.as_bytes().to_vec()),
        Encoding::Utf8Bom => Ok([&[0xef, 0xbb, 0xbf][..], text.as_bytes()].concat()),
        Encoding::Cp932 => {
            let (bytes, _, errors) = SHIFT_JIS.encode(text);
            if errors {
                return Err(FileError::new(
                    "encoding",
                    "CP932で表現できない文字があります。UTF-8に変更して保存してください",
                ));
            }
            Ok(bytes.into_owned())
        }
    }
}

pub fn revision(bytes: &[u8]) -> String {
    blake3::hash(bytes).to_hex().to_string()
}

pub fn read_file(path: &Path) -> FileResult<Opened> {
    let start = Instant::now();
    let bytes = read_bytes(path, MAX_FILE_BYTES)?;
    let (text, format) = decode(&bytes)?;
    Ok(Opened {
        path: path.to_path_buf(),
        text,
        format,
        revision: revision(&bytes),
        elapsed_ms: start.elapsed().as_secs_f64() * 1000.0,
        bytes: bytes.len() as u64,
    })
}

pub fn atomic_write(path: &Path, bytes: &[u8], expected: Option<&str>) -> FileResult<()> {
    let parent = path
        .parent()
        .ok_or_else(|| FileError::new("invalid", "親フォルダがありません"))?;
    let mut temporary = NamedTempFile::new_in(parent)?;
    temporary.write_all(bytes)?;
    if let Ok(metadata) = fs::metadata(path) {
        if metadata.permissions().readonly() {
            return Err(FileError::new("io", "読み取り専用ファイルです"));
        }
        temporary
            .as_file()
            .set_permissions(metadata.permissions())?;
    }
    temporary.as_file().sync_all()?;
    let current = match read_bytes(path, MAX_FILE_BYTES) {
        Ok(bytes) => Some(revision(&bytes)),
        Err(error) if error.kind == "missing" => None,
        Err(error) => return Err(error),
    };
    if current.as_deref() != expected {
        return Err(FileError {
            kind: "conflict",
            message: "ファイルが外部で変更されました".into(),
            revision: current,
        });
    }
    match current {
        Some(_) => {
            temporary.persist(path).map_err(|error| error.error)?;
        }
        None => {
            temporary
                .persist_noclobber(path)
                .map_err(|error| error.error)?;
        }
    }
    Ok(())
}

pub fn write_file(
    path: &Path,
    text: &str,
    format: Format,
    expected: Option<&str>,
) -> FileResult<String> {
    let bytes = encode(text, format)?;
    if bytes.len() as u64 > MAX_FILE_BYTES {
        return Err(FileError::new("large", "保存サイズの上限は32 MiBです"));
    }
    atomic_write(path, &bytes, expected)?;
    Ok(revision(&bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preserves_supported_text_formats() {
        for encoding in [Encoding::Utf8, Encoding::Utf8Bom, Encoding::Cp932] {
            for ending in [Ending::Lf, Ending::Crlf] {
                let format = Format { encoding, ending };
                let bytes = encode("付箋①\n二行目\n", format).unwrap();
                assert_eq!(decode(&bytes).unwrap(), ("付箋①\n二行目\n".into(), format));
            }
        }
    }

    #[test]
    fn preserves_external_edits_and_unencodable_saves() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("付箋.txt");
        let format = Format {
            encoding: Encoding::Cp932,
            ending: Ending::Lf,
        };
        let original = write_file(&path, "最初", format, None).unwrap();
        assert_eq!(
            write_file(&path, "📝", format, Some(&original))
                .unwrap_err()
                .kind,
            "encoding"
        );
        assert_eq!(read_file(&path).unwrap().text, "最初");
        fs::write(&path, "外部").unwrap();
        let conflict = write_file(&path, "変更", format, Some(&original)).unwrap_err();
        assert_eq!(conflict.kind, "conflict");
        assert_eq!(read_file(&path).unwrap().text, "外部");
        write_file(&path, "変更", format, conflict.revision.as_deref()).unwrap();
        assert_eq!(read_file(&path).unwrap().text, "変更");
    }
}
