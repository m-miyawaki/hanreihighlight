'use strict';
// 判決文等の見出し構造の解析（VS Code に依存しない）

const WS = '[ \\t　]';
const KAN = '[一二三四五六七八九十百〇]+';
const NUM = '[0-9０-９]{1,3}';
const SEP = `(?:${WS}+|[．.、，](?![0-9０-９])${WS}*)`;
// 「（１）のとおり」「（ア）及び（イ）」のように、文の途中の行が番号で始まっているもの
const NOT_TEXT = '(?!のとおり|の[^ 　]{0,12}(?:と|に|は|を|が)|及び|ないし|又は|並びに|から|記載|と同|に(?:つ|お|記|述|関|係|よ|対)|は[、，]|[、，。）])';

// 番号の種類。rank は、途中の番号から始まっている場合などに使う標準的な深さ
const STYLES = [
    { style: '編', rank: 1, re: `第(?:${KAN}|${NUM})編(?:の${KAN})?${WS}+(?=[^。]+$)` },
    { style: '章', rank: 2, re: `第(?:${KAN}|${NUM})章(?:の${KAN})?${WS}+(?=[^。]+$)` },
    { style: '節', rank: 3, re: `第(?:${KAN}|${NUM})節(?:の${KAN})?${WS}+(?=[^。]+$)` },
    { style: '款', rank: 4, re: `第(?:${KAN}|${NUM})款(?:の${KAN})?${WS}+(?=[^。]+$)` },
    { style: '第1', rank: 10, re: `第(?:${KAN}|${NUM})(?:の(?:${KAN}|${NUM}))?(?:${SEP}|$)` },
    { style: '一', rank: 11, re: `${KAN}(?:の${KAN})?${SEP}` },
    { style: '1-1', rank: 13, re: `${NUM}(?:[-－‐−]${NUM})+${SEP}` },
    { style: '1', rank: 12, re: `${NUM}(?:の${NUM})?(?:[(（]${NUM}[)）]${WS}*|${SEP})` },
    { style: '(一)', rank: 13, re: `[(（]${KAN}[)）]${NOT_TEXT}${WS}*` },
    { style: '(1)', rank: 14, re: `[(（]${NUM}[)）]${NOT_TEXT}${WS}*` },
    { style: '1)', rank: 14.5, re: `${NUM}[)）]${NOT_TEXT}${WS}*` },
    { style: 'ア', rank: 15, re: `[ア-ン]${SEP}` },
    { style: '(ア)', rank: 16, re: `[(（][ア-ン][)）]${NOT_TEXT}${WS}*` },
    { style: 'ア)', rank: 16.5, re: `[ア-ン][)）]${NOT_TEXT}${WS}*` },
    { style: 'a', rank: 17, re: `(?:[ａ-ｚＡ-Ｚ]${SEP}|[a-zA-Z](?:　|[．.]${WS}+))` },
    { style: '(a)', rank: 18, re: `[(（][a-zａ-ｚA-ZＡ-Ｚ][)）]${NOT_TEXT}${WS}*` },
    { style: '①', rank: 19, re: `[①-⑳]${WS}+` },
].map(s => ({ ...s, re: new RegExp(`^${WS}*(${s.re})`) }));

const FIRST = /^第?[(（]?(?:[1１一アイaａAＡ①])(?:の|[-－‐−(（)）．.、， \t　編章節款]|$)/;
const PART = /^(?:[^ぁ-ん、。，．]{0,10}|事実及び)(?:判決|決定|主文|理由|事実)$/;
const SUBPART = /^(?:当裁判所の判断|争点に対する判断|上告.{0,20}の上告理由)$/;
const APPENDIX = /^(?:[(（]?別[紙表][)）]?(?:[^。、，]{0,30})|[^ぁ-ん。、，]{0,10}目録(?:[一二三四五六七八九十百〇0-9０-９（）]+)?)$/;
const BRACKET = new RegExp(`^${WS}*([<＜【〔［《][^。]{1,40}[>＞】〕］》])${WS}*$`);

const squeeze = s => s.replace(/[ \t　]+/g, '');

function classify(line) {
    const compact = squeeze(line);
    if (!compact) return null;
    if (compact.length <= 45) {
        const b = BRACKET.exec(line);
        const inner = b ? squeeze(b[1]).slice(1, -1) : compact;
        if (PART.test(inner)) return { kind: 'part', rank: 0, label: compact, text: '' };
        if (SUBPART.test(inner)) return { kind: 'part', rank: 0.5, label: compact, text: '' };
        // 「別紙目録記載の」のような文の途中の行は除く
        if (APPENDIX.test(inner) && !/(?:記載|のとおり|の|は|を|に|と|が|及び|いう)$/.test(inner)) return { kind: 'part', rank: 0, label: line.trim(), text: '' };
        if (b) return { kind: 'bracket', style: '【】', label: b[1], text: '' };
    }
    for (const s of STYLES) {
        const m = s.re.exec(line);
        if (!m) continue;
        const text = line.slice(m[0].length).trim();
        if (!text && s.style !== '第1') return null;
        return { kind: 'number', style: s.style, rank: s.rank, label: m[1].trim(), text, first: FIRST.test(m[1]) };
    }
    return null;
}

/** 戻り値: 見出しの木（{ kind, label, text, line, endLine, children }） */
function parse(lines) {
    const root = { rank: -1, children: [], line: 0 };
    const stack = [root];
    const top = () => stack[stack.length - 1];
    const closeTo = (size, before) => {
        while (stack.length > size) {
            const n = stack.pop();
            let end = before - 1;
            while (end > n.line && !lines[end].trim()) end--;
            n.endLine = end;
        }
    };
    for (let i = 0; i < lines.length; i++) {
        const c = classify(lines[i]);
        if (!c) continue;
        // 同じ種類の見出しが上位にあればその続き、なければ、
        // 「１」「ア」など最初の番号なら一段深い階層、途中の番号なら標準的な深さに置く
        let at = c.kind === 'part' ? -1 : stack.findIndex(n => n.style === c.style);
        if (at < 0) {
            if (c.kind === 'part' || (c.kind === 'number' && (!c.first || c.rank < 10))) {
                at = stack.findIndex(n => n.rank >= c.rank);
            }
            if (at < 0) at = stack.length;
        }
        closeTo(at, i);
        const node = { ...c, line: i, endLine: i, children: [] };
        if (c.kind === 'bracket') node.rank = top().rank + 0.1;
        top().children.push(node);
        stack.push(node);
    }
    closeTo(1, lines.length);
    return root.children;
}

module.exports = { parse, classify };
