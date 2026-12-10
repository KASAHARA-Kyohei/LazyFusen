export const treeBindings = [
  { action: 'down', keys: ['j', 'ArrowDown'], label: '次の項目' },
  { action: 'up', keys: ['k', 'ArrowUp'], label: '前の項目' },
  { action: 'collapse', keys: ['h', 'ArrowLeft', 'C'], label: '折りたたむ・親へ' },
  { action: 'enter', keys: ['l', 'ArrowRight', 'Enter'], label: '展開・ファイルを開く' },
  { action: 'create', keys: ['a'], label: '新規ファイル（末尾 / でフォルダ）' },
  { action: 'directory', keys: ['A'], label: '新規フォルダ' },
  { action: 'rename', keys: ['r'], label: '名前を変更' },
  { action: 'basename', keys: ['b'], label: '拡張子の前を選んで名前変更' },
  { action: 'trash', keys: ['d'], label: 'ごみ箱へ移動' },
  { action: 'yank', keys: ['y'], label: 'コピー元にする' },
  { action: 'cut', keys: ['x'], label: '切り取り元にする' },
  { action: 'paste', keys: ['p'], label: '貼り付け' },
  { action: 'copy', keys: ['c'], label: 'コピー先を入力' },
  { action: 'move', keys: ['m'], label: '移動先を入力' },
  { action: 'path', keys: ['Y'], label: '絶対パスをコピー' },
  { action: 'search', keys: ['/'], label: 'フォルダ内のファイル検索' },
  { action: 'vertical', keys: ['s'], label: '左右に分割して開く' },
  { action: 'horizontal', keys: ['S'], label: '上下に分割して開く' },
  { action: 'collapseAll', keys: ['z'], label: 'すべて折りたたむ' },
  { action: 'refresh', keys: ['R'], label: '再読み込み' },
  { action: 'hidden', keys: ['H'], label: '隠しファイルの表示切り替え' },
  { action: 'menu', keys: ['ContextMenu'], label: '項目メニュー' },
  { action: 'close', keys: ['q'], label: 'エクスプローラーを閉じる' },
  { action: 'help', keys: ['?'], label: 'キー操作一覧' },
] as const

export type TreeAction = (typeof treeBindings)[number]['action']
export const treeActionByKey = new Map<string, TreeAction>(
  treeBindings.flatMap(({ keys, action }) => keys.map(key => [key, action] as const)),
)
