/**
 * Markdownエディタのツールバー用の編集処理
 *
 * どの関数も (text, start, end) を受け取り、本文の置き換え方を返す。
 * { from, to, insert, selStart, selEnd }
 *   from〜to を insert に置き換え、その後 selStart〜selEnd を選択する
 */

// 選択範囲の前後の空白を除く（"**太字 **" のように空白が入ると装飾として認識されないため）
function trimSelection(text, start, end) {
  while (start < end && /\s/.test(text[start])) start++;
  while (end > start && /\s/.test(text[end - 1])) end--;
  return [start, end];
}

/**
 * 太字・斜体を付け外しする
 * 日本語の文中では "_" が斜体として認識されないため、斜体にも "*" を使う
 * @param {number} size - "*" の数（1: 斜体、2: 太字）
 */
function toggleEmphasis(text, rawStart, rawEnd, size) {
  let [start, end] = trimSelection(text, rawStart, rawEnd);
  // "**太字**" のように記号ごと選択されているときは、記号の内側を対象にする
  const selected = text.slice(start, end);
  const inner = selected.match(/^(\*{1,3})([^*][\s\S]*?)\1$/);
  if (inner) {
    start += inner[1].length;
    end -= inner[1].length;
  }

  let before = 0;
  while (text[start - 1 - before] === "*") before++;
  let after = 0;
  while (text[end + after] === "*") after++;
  const count = Math.min(before, after);
  const isActive = size === 1 ? count % 2 === 1 : count >= 2;

  const content = text.slice(start, end);
  if (isActive) {
    return {
      from: start - size,
      to: end + size,
      insert: content,
      selStart: start - size,
      selEnd: end - size,
    };
  }
  const mark = "*".repeat(size);
  return {
    from: start,
    to: end,
    insert: `${mark}${content}${mark}`,
    selStart: start + size,
    selEnd: end + size,
  };
}

// コード: 1行ならインラインコード、複数行ならコードブロックにする
function toggleCode(text, start, end) {
  const selected = text.slice(start, end);
  if (selected.includes("\n")) {
    const open = `${start > 0 && text[start - 1] !== "\n" ? "\n" : ""}\`\`\`\n`;
    const close = `${selected.endsWith("\n") ? "" : "\n"}\`\`\`${
      end < text.length && text[end] !== "\n" ? "\n" : ""
    }`;
    return {
      from: start,
      to: end,
      insert: `${open}${selected}${close}`,
      selStart: start + open.length,
      selEnd: end + open.length,
    };
  }
  if (text[start - 1] === "`" && text[end] === "`") {
    return {
      from: start - 1,
      to: end + 1,
      insert: selected,
      selStart: start - 1,
      selEnd: end - 1,
    };
  }
  return {
    from: start,
    to: end,
    insert: `\`${selected}\``,
    selStart: start + 1,
    selEnd: end + 1,
  };
}

// リンク: 挿入後、次に入力する部分（URL、またはURLを選択していたときはリンク文字列）を選択する
function insertLink(text, start, end) {
  const selected = text.slice(start, end);
  if (/^https?:\/\/\S+$/.test(selected)) {
    return {
      from: start,
      to: end,
      insert: `[](${selected})`,
      selStart: start + 1,
      selEnd: start + 1,
    };
  }
  const insert = `[${selected}](url)`;
  // リンク文字列が空なら、先にリンク文字列を入力できるようにする
  const urlStart = start + selected.length + 3;
  return {
    from: start,
    to: end,
    insert,
    selStart: selected ? urlStart : start + 1,
    selEnd: selected ? urlStart + 3 : start + 1,
  };
}

const LIST_PREFIX = /^(\s*)(?:[-*+] \[[ xX]\] |[-*+] |\d+\. )/;

// 行頭に記号を付ける装飾。matches: 装飾済みか / remove: 外す / add: 付ける（index は対象行の連番）
const LINE_STYLES = {
  heading: {
    matches: (line) => /^### /.test(line),
    remove: (line) => line.replace(/^### /, ""),
    add: (line) => `### ${line.replace(/^#{1,6} /, "")}`,
  },
  quote: {
    includeBlank: true,
    matches: (line) => /^> ?/.test(line),
    remove: (line) => line.replace(/^> ?/, ""),
    add: (line) => `> ${line}`,
  },
  unorderedList: {
    matches: (line) => /^\s*[-*+] (?!\[[ xX]\] )/.test(line),
    remove: (line) => line.replace(LIST_PREFIX, "$1"),
    add: (line) => line.replace(LIST_PREFIX, "$1").replace(/^(\s*)/, "$1- "),
  },
  orderedList: {
    matches: (line) => /^\s*\d+\. /.test(line),
    remove: (line) => line.replace(LIST_PREFIX, "$1"),
    add: (line, index) =>
      line.replace(LIST_PREFIX, "$1").replace(/^(\s*)/, `$1${index + 1}. `),
  },
  taskList: {
    matches: (line) => /^\s*[-*+] \[[ xX]\] /.test(line),
    remove: (line) => line.replace(LIST_PREFIX, "$1"),
    add: (line) => line.replace(LIST_PREFIX, "$1").replace(/^(\s*)/, "$1- [ ] "),
  },
};

// 選択範囲を含む行全体に、行頭の装飾を付け外しする
function toggleLines(text, start, end, style) {
  // 行末の改行まで選択しているときは、次の行を対象に含めない
  const lastPos = end > start && text[end - 1] === "\n" ? end - 1 : end;
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const nextBreak = text.indexOf("\n", lastPos);
  const to = nextBreak === -1 ? text.length : nextBreak;

  const lines = text.slice(from, to).split("\n");
  const isTarget = (line) =>
    lines.length === 1 || style.includeBlank || line.trim() !== "";
  const targets = lines.filter(isTarget);
  const isActive = targets.length > 0 && targets.every(style.matches);

  let index = 0;
  const insert = lines
    .map((line) => {
      if (!isTarget(line)) return line;
      return isActive ? style.remove(line) : style.add(line, index++);
    })
    .join("\n");

  // 選択していないときは、カーソルを同じ文字の位置に保つ
  if (start === end) {
    const pos = Math.max(from, start + insert.length - (to - from));
    return { from, to, insert, selStart: pos, selEnd: pos };
  }
  return { from, to, insert, selStart: from, selEnd: from + insert.length };
}

/**
 * リストの行で改行したときに、次の行へ記号を引き継ぐ（番号は1つ進め、タスクは未完了にする）
 * 記号だけの行で改行したときは、記号を消してリストを終える
 * @returns 本文の置き換え方。リストの行でなければ null（通常の改行にする）
 */
export function continueList(text, start, end) {
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const nextBreak = text.indexOf("\n", start);
  const line = text.slice(from, nextBreak === -1 ? text.length : nextBreak);

  const prefix = line.match(LIST_PREFIX)?.[0];
  // カーソルが記号より前や途中にあるときは引き継がない
  if (!prefix || start < from + prefix.length) return null;
  // コードブロックの中（開始の ``` が閉じられていない位置）では引き継がない
  const fences = text.slice(0, from).match(/^\s*```/gm) || [];
  if (fences.length % 2 === 1) return null;

  if (start === end && line.slice(prefix.length).trim() === "") {
    return { from, to: from + line.length, insert: "", selStart: from, selEnd: from };
  }

  const nextPrefix = prefix
    .replace(/\d+/, (n) => String(Number(n) + 1))
    .replace(/\[[xX]\]/, "[ ]");
  const insert = `\n${nextPrefix}`;
  const pos = start + insert.length;
  return { from: start, to: end, insert, selStart: pos, selEnd: pos };
}

export const markdownActions = {
  heading: (text, start, end) => toggleLines(text, start, end, LINE_STYLES.heading),
  bold: (text, start, end) => toggleEmphasis(text, start, end, 2),
  italic: (text, start, end) => toggleEmphasis(text, start, end, 1),
  quote: (text, start, end) => toggleLines(text, start, end, LINE_STYLES.quote),
  code: toggleCode,
  link: insertLink,
  unorderedList: (text, start, end) =>
    toggleLines(text, start, end, LINE_STYLES.unorderedList),
  orderedList: (text, start, end) =>
    toggleLines(text, start, end, LINE_STYLES.orderedList),
  taskList: (text, start, end) => toggleLines(text, start, end, LINE_STYLES.taskList),
};
