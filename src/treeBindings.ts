import { t } from './i18n'
export const treeBindings = [
  { action: 'down', keys: ['j', 'ArrowDown'], get label() { return t('次の項目') } },
  { action: 'up', keys: ['k', 'ArrowUp'], get label() { return t('前の項目') } },
  { action: 'collapse', keys: ['h', 'ArrowLeft', 'C'], get label() { return t('折りたたむ・親へ') } },
  { action: 'enter', keys: ['l', 'ArrowRight', 'Enter'], get label() { return t('展開・ファイルを開く') } },
  { action: 'create', keys: ['a'], get label() { return t('新規ファイル（末尾 / でフォルダ）') } },
  { action: 'directory', keys: ['A'], get label() { return t('新規フォルダ') } },
  { action: 'rename', keys: ['r'], get label() { return t('名前を変更') } },
  { action: 'basename', keys: ['b'], get label() { return t('拡張子の前を選んで名前変更') } },
  { action: 'trash', keys: ['d'], get label() { return t('ごみ箱へ移動') } },
  { action: 'yank', keys: ['y'], get label() { return t('コピー元にする') } },
  { action: 'cut', keys: ['x'], get label() { return t('切り取り元にする') } },
  { action: 'paste', keys: ['p'], get label() { return t('貼り付け') } },
  { action: 'copy', keys: ['c'], get label() { return t('コピー先を入力') } },
  { action: 'move', keys: ['m'], get label() { return t('移動先を入力') } },
  { action: 'path', keys: ['Y'], get label() { return t('絶対パスをコピー') } },
  { action: 'search', keys: ['/'], get label() { return t('フォルダ内のファイル検索') } },
  { action: 'vertical', keys: ['s'], get label() { return t('左右に分割して開く') } },
  { action: 'horizontal', keys: ['S'], get label() { return t('上下に分割して開く') } },
  { action: 'collapseAll', keys: ['z'], get label() { return t('すべて折りたたむ') } },
  { action: 'refresh', keys: ['R'], get label() { return t('再読み込み') } },
  { action: 'hidden', keys: ['H'], get label() { return t('隠しファイルの表示切り替え') } },
  { action: 'menu', keys: ['ContextMenu'], get label() { return t('項目メニュー') } },
  { action: 'close', keys: ['q'], get label() { return t('エクスプローラーを閉じる') } },
  { action: 'help', keys: ['?'], get label() { return t('キー操作一覧') } },
] as const

export type TreeAction = (typeof treeBindings)[number]['action']
export const treeActionByKey = new Map<string, TreeAction>(
  treeBindings.flatMap(({ keys, action }) => keys.map(key => [key, action] as const)),
)
