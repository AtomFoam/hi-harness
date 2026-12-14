import { attachmentMarkdown } from '../attachments.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { MessageMarkdown, UserMessage } from './message-markdown.js';

test('assistant Markdown renders readable structure with inert source HTML and web-only links', () => {
  const text = [
    '## 每周计划',
    '',
    '### 回顾',
    '',
    '**本周重点**与 `notes.md`。',
    '',
    '- 整理事项',
    '  1. 安排时间',
    '',
    '- [ ] 准备材料',
    '- [x] 完成回顾',
    '',
    '[参考](https://example.com/guide) 和 http://example.com/notes',
    '',
    '[本地文件](../notes.md) [命令](javascript:alert(1))',
    '',
    '![行程示意](https://example.com/route.png)',
    '',
    '```sh',
    'printf "<计划>"',
    '  keep_indentation',
    '```',
    '',
    '| 事项 | 时间 |',
    '| --- | --- |',
    '| 整理 | 周五 |',
    '',
    '<script>alert("source")</script>',
  ].join('\n');
  const html = renderToStaticMarkup(<MessageMarkdown text={text} />);
  assert.match(html, /<h2>每周计划<\/h2>/);
  assert.match(html, /<h3>回顾<\/h3>/);
  assert.match(html, /<strong>本周重点<\/strong>/);
  assert.match(html, /<code>notes\.md<\/code>/);
  assert.match(html, /<ol>\s*<li>安排时间<\/li>/);
  assert.equal((html.match(/type="checkbox" disabled=""/g) ?? []).length, 2);
  assert.match(html, /type="checkbox" disabled="" checked=""/);
  assert.equal((html.match(/<a /g) ?? []).length, 2);
  assert.match(html, /href="https:\/\/example\.com\/guide"/);
  assert.match(html, /href="http:\/\/example\.com\/notes"/);
  assert.match(html, /本地文件.*命令/);
  assert.match(html, /行程示意/);
  assert.doesNotMatch(html, /<img|target=|javascript:|route\.png/);
  assert.match(
    html,
    /<pre><code class="language-sh">printf &quot;&lt;计划&gt;&quot;\n  keep_indentation\n<\/code><\/pre>/,
  );
  assert.match(html, /class="markdown-table"><table>/);
  assert.match(html, /<td>周五<\/td>/);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>/);
});

test('relative, protocol-relative, control-character and file-scheme links cannot reveal files', () => {
  const html = renderToStaticMarkup(
    <MessageMarkdown
      text={[
        '[相对](../report.md)',
        '[网络](//server/report.md)',
        '[编码网络](/%2Fserver/report.md)',
        '[控制字符](/Users/example/%00report.md)',
        '[文件协议](file:///Users/example/report.md)',
      ].join(' ')}
    />,
  );
  assert.doesNotMatch(html, /<button |<a |href=/);
  assert.match(html, /相对.*网络.*编码网络.*控制字符.*文件协议/);
});

test('local attachment paths survive spaces and Markdown delimiters without formatting user text', () => {
  const path = '/workspace/.hh-attachments/one/图片 [x](y)#?%.gif';
  const text =
    '**literal**\n\n' + attachmentMarkdown({ path, name: '图片 [x](y)#?%.gif', kind: 'image' });
  const html = renderToStaticMarkup(<UserMessage text={text} />);
  assert.match(html, /\*\*literal\*\*/);
  assert.doesNotMatch(html, /<strong>/);
  assert.ok(html.includes('data-image-path="' + path.replaceAll('&', '&amp;') + '"'));
  assert.match(html, /放大预览/);
  const assistant = renderToStaticMarkup(
    <MessageMarkdown text={attachmentMarkdown({ path, name: '结果', kind: 'image' })} />,
  );
  assert.match(assistant, /data-image-path=/);
  const untrusted = renderToStaticMarkup(
    <MessageMarkdown text="![bad](file:///etc/password) ![remote](https://example.com/a.png)" />,
  );
  assert.doesNotMatch(untrusted, /data-image-path=|<img/);
});

test('CJK punctuation supports emphasis without changing code or link destinations', () => {
  const text =
    '中国古代律学称之为**“往而不返”**。也称*「示例」*。 `**“原文”**` [示例](https://example.org/a_b)';
  const html = renderToStaticMarkup(<MessageMarkdown text={text} />);
  assert.ok(html.includes('称之为<strong>“往而不返”</strong>。'));
  assert.ok(html.includes('也称<em>「示例」</em>。'));
  assert.ok(html.includes('<code>**“原文”**</code>'));
  assert.ok(html.includes('href="https://example.org/a_b"'));
});

test('inline and display math coexist with prices, literal code and footnotes', () => {
  const text = [
    'Pay $5 and $10. Ratio $2:1$.[^note]',
    '$$\\frac{3}{2}$$',
    '$$\nx^2\n$$',
    '`$x$`',
    '```ts\nconst cost = "$5 and $10";\n```',
    '[^note]: Details',
  ].join('\n\n');
  const html = renderToStaticMarkup(<MessageMarkdown text={text} />);
  assert.equal((html.match(/class="katex"/g) ?? []).length, 3);
  assert.equal((html.match(/class="katex-display"/g) ?? []).length, 2);
  assert.ok(html.includes('$5 and $10'));
  assert.ok(html.includes('<code>$x$</code>'));
  assert.ok(html.includes('const cost = &quot;$5 and $10&quot;'));
  assert.ok(html.includes('data-footnote-ref'));
});

test('malformed math stays visible and untrusted TeX cannot create links or images', () => {
  const text = String.raw`$\frac{$ and $\href{https://example.org}{click}$ and $\includegraphics{https://example.org/x}$`;
  const html = renderToStaticMarkup(<MessageMarkdown text={text} />);
  assert.ok(html.includes('katex-error'));
  assert.doesNotMatch(html, /<a |<img/);
});

test('escaped prices and fenced math examples remain literal alongside real math', () => {
  const text = ['\\$5 and \\$10. $x^2$', '```math\n$x+y$\n```'].join('\n\n');
  const html = renderToStaticMarkup(<MessageMarkdown text={text} />);
  assert.equal((html.match(/class="katex"/g) ?? []).length, 1);
  assert.ok(html.includes('$5 and $10'));
  assert.ok(html.includes('<pre><code>$x+y$'));
});

test('prices do not consume the next formula, emphasis or inline code', () => {
  const text = ['$5 and $x^2$', '$5 **or** $10', 'Pay $5 with `$code$`', '$2 + 3 = 5$'].join(
    '\n\n',
  );
  const html = renderToStaticMarkup(<MessageMarkdown text={text} />);
  assert.equal((html.match(/class="katex"/g) ?? []).length, 2);
  assert.ok(html.includes('$5 <strong>or</strong> $10'));
  assert.ok(html.includes('Pay $5 with <code>$code$</code>'));
});
