import { useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkCjkFriendly from "remark-cjk-friendly";
import remarkGfm from "remark-gfm";
import { continueList, markdownActions } from "../libs/markdownEdit";

// remarkCjkFriendly: 「**「強調」**です」のような日本語の文中の装飾を認識させる
const remarkPlugins = [remarkGfm, remarkBreaks, remarkCjkFriendly];

const markdownComponents = {
  // 編集中の内容が失われないよう、リンクは別タブで開く
  a: ({ node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" />,
};

const LIST_LINES = <path d="M10 6h11M10 12h11M10 18h11" />;

// ツールバーのボタン（nullは区切り線）。key は Ctrl / ⌘ と組み合わせるショートカット
const TOOLBAR = [
  { action: "heading", label: "見出し", icon: <path d="M6 4v16M18 4v16M6 12h12" /> },
  {
    action: "bold",
    label: "太字",
    key: "b",
    icon: <path d="M7 4h6a4 4 0 0 1 0 8H7zM7 12h7a4 4 0 0 1 0 8H7z" strokeWidth="3" />,
  },
  { action: "italic", label: "斜体", key: "i", icon: <path d="M10 4h8M6 20h8M14 4l-4 16" /> },
  { action: "quote", label: "引用", icon: <path d="M4 5v14M9 6h11M9 12h11M9 18h7" /> },
  { action: "code", label: "コード", key: "e", icon: <path d="M8 6l-6 6 6 6M16 6l6 6-6 6" /> },
  {
    action: "link",
    label: "リンク",
    key: "k",
    icon: (
      <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7L12 5M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7L12 19" />
    ),
  },
  null,
  {
    action: "unorderedList",
    label: "箇条書き",
    icon: (
      <>
        {LIST_LINES}
        <path d="M4 6h.01M4 12h.01M4 18h.01" strokeWidth="4" />
      </>
    ),
  },
  {
    action: "orderedList",
    label: "番号付きリスト",
    icon: (
      <>
        {LIST_LINES}
        <path d="M3 4.5L4.5 4v5M3 15h3l-3 4h3" strokeWidth="1.5" />
      </>
    ),
  },
  {
    action: "taskList",
    label: "タスクリスト",
    icon: <path d="M3 6l1.5 1.5L7.5 4M3 17l1.5 1.5 3-3.5M12 6h9M12 17h9" />,
  },
];

const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);
const buttonTitle = ({ label, key }) =>
  key ? `${label}（${isMac ? "⌘" : "Ctrl+"}${key.toUpperCase()}）` : label;

/**
 * Markdown対応のテキストエリア（編集・プレビューの切り替えと、編集ツールバー付き）。最初はプレビューを表示する
 * 親が縦並びのflexなら、余っている高さいっぱいに広がる
 */
function MarkdownEditor({ id, label, value, onChange, disabled = false, placeholder }) {
  const [isPreview, setIsPreview] = useState(true);
  const textareaRef = useRef(null);

  // 編集処理を実行する。置き換えるものがなければ false を返す
  const runEdit = (edit) => {
    const textarea = textareaRef.current;
    if (!textarea || disabled) return false;
    const result = edit(textarea.value, textarea.selectionStart, textarea.selectionEnd);
    if (!result) return false;
    const { from, to, insert, selStart, selEnd } = result;

    textarea.focus();
    textarea.setSelectionRange(from, to);
    // execCommand なら「元に戻す」が効く（inputイベントも発生し、onChangeが呼ばれる）
    const done = insert
      ? document.execCommand("insertText", false, insert)
      : from === to || document.execCommand("delete");
    if (!done) {
      textarea.setRangeText(insert, from, to);
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    }
    textarea.setSelectionRange(selStart, selEnd);
    return true;
  };

  const handleKeyDown = (e) => {
    // 日本語変換を確定するEnterは除く（Safariでは isComposing が false になるため keyCode も見る）
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === "Enter" && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
      if (runEdit(continueList)) e.preventDefault();
      return;
    }
    const hasModifier = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
    if (!hasModifier || e.shiftKey || e.altKey) return;
    const item = TOOLBAR.find((t) => t?.key === e.key.toLowerCase());
    if (!item) return;
    e.preventDefault();
    runEdit(markdownActions[item.action]);
  };

  const modeClass = (active) =>
    `px-3 py-1 text-sm rounded ${
      active ? "bg-white border border-gray-300 font-medium" : "text-gray-600 hover:bg-gray-200"
    }`;

  return (
    <div className="grow flex flex-col border border-gray-300 rounded-md shadow-sm focus-within:ring-2 focus-within:ring-blue-400">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 p-1 bg-gray-100 border-b border-gray-300 rounded-t-md">
        <div className="flex gap-1">
          <button
            type="button"
            aria-pressed={!isPreview}
            className={modeClass(!isPreview)}
            onClick={() => setIsPreview(false)}
          >
            編集
          </button>
          <button
            type="button"
            aria-pressed={isPreview}
            className={modeClass(isPreview)}
            onClick={() => setIsPreview(true)}
          >
            プレビュー
          </button>
        </div>
        <div
          className={`flex flex-wrap items-center ${isPreview ? "invisible" : ""}`}
          role="toolbar"
          aria-label="Markdownの書式"
        >
          {TOOLBAR.map((item, i) =>
            item ? (
              <button
                key={item.action}
                type="button"
                disabled={disabled}
                title={buttonTitle(item)}
                aria-label={item.label}
                className="p-1.5 rounded text-gray-600 hover:bg-gray-200 hover:text-gray-900 disabled:opacity-40"
                // テキストエリアのフォーカスと選択範囲を保つ
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => runEdit(markdownActions[item.action])}
              >
                <svg
                  viewBox="0 0 24 24"
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  {item.icon}
                </svg>
              </button>
            ) : (
              <span key={`separator-${i}`} className="w-px h-5 mx-1 bg-gray-300" />
            )
          )}
        </div>
      </div>

      <div className="relative grow flex flex-col">
        {/* プレビューはテキストエリアに重ねる（切り替えても高さと「元に戻す」の履歴を保つ） */}
        <textarea
          ref={textareaRef}
          id={id}
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          placeholder={placeholder}
          // 16px未満だとiOSのSafariがフォーカス時に拡大するため、スマートフォンではtext-baseにする
          className={`block grow w-full h-56 min-h-56 p-2 text-base sm:text-sm resize-y rounded-b-md focus:outline-none ${
            isPreview ? "invisible" : ""
          }`}
        />
        {isPreview && (
          <div className="markdown-body absolute inset-0 overflow-y-auto p-3 text-sm">
            {value.trim() ? (
              <Markdown remarkPlugins={remarkPlugins} components={markdownComponents}>
                {value}
              </Markdown>
            ) : (
              // 内容の取得前（disabled）は、空と決まっていないので表示しない
              !disabled && <p className="text-gray-500">プレビューする内容がありません。</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default MarkdownEditor;
