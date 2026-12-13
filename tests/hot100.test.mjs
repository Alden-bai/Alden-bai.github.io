import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createMarkdownRenderer } from 'vitepress'
import { hot100Topics } from '../docs/.vitepress/hot100.mjs'
import { renderNoteSearch } from '../docs/.vitepress/note-search.mjs'

const relativePath = 'notes/力扣刷题/hot100.md'
const source = readFileSync(resolve('docs', relativePath), 'utf8')
const md = await createMarkdownRenderer(resolve('docs'), { config: md => md.use(hot100Topics) })
const original = md.parse(source, {})
const grouped = md.parse(source, { relativePath })
const ids = (tokens, tag) => tokens.filter(t => t.type === 'heading_open' && t.tag === tag).map(t => t.attrGet('id'))

test('Hot 100 按题单顺序分为 17 个专题，每题仅出现一次', () => {
  const sections = []
  for (const token of grouped) {
    if (token.type !== 'heading_open') continue
    if (token.tag === 'h2') sections.push([token.attrGet('id'), 0])
    if (token.tag === 'h3') sections.at(-1)[1]++
  }
  assert.deepEqual(sections, [
    ['哈希', 3], ['双指针', 4], ['滑动窗口', 2], ['子串', 3], ['普通数组', 5], ['矩阵', 4],
    ['链表', 14], ['二叉树', 15], ['图论', 4], ['回溯', 8], ['二分查找', 6], ['栈', 5],
    ['堆', 3], ['贪心算法', 4], ['动态规划', 10], ['多维动态规划', 5], ['技巧', 5]
  ])
  const numbers = ids(grouped, 'h3').map(id => Number(id.match(/^_(\d+)/)[1]))
  assert.equal(new Set(numbers).size, 100)
  assert.deepEqual(numbers.slice(0, 3), [1, 49, 128])
  assert.equal(numbers[34], 146)
  assert.equal(numbers[50], 200)
  assert.ok(ids(grouped, 'h4').includes('解法2'))
})

test('保留旧锚点、个人说明和不同代码，重复的岛屿 DFS 只显示一次', () => {
  const anchors = grouped.map(t => t.attrGet('id')).filter(Boolean)
  for (const token of original.filter(t => t.type === 'heading_open')) {
    assert.ok(anchors.includes(token.attrGet('id')), token.attrGet('id'))
  }
  const fences = tokens => tokens.filter(t => t.type === 'fence').map(t => t.content)
  assert.deepEqual(new Set(fences(grouped)), new Set(fences(original)))
  const islands = grouped.slice(grouped.findIndex(t => t.attrGet('id')?.startsWith('_200-')),
    grouped.findIndex(t => t.attrGet('id')?.startsWith('_994-')))
  assert.equal(fences(islands).filter(code => code.includes('numIslands')).length, 2)
  assert.ok(islands.some(t => t.content.includes('图论的dfs')))
  assert.ok(islands.some(t => t.content.includes('我自己写的时候用了bfs')))
})

test('仅转换指定笔记，保留原题链接、搜索锚点和代码中的标题', () => {
  const sample = '## [146. LRU 缓存](https://leetcode.cn/problems/lru-cache/)\n\n~~~text\n## 1. 示例\n~~~'
  const html = md.render(sample, { relativePath })
  assert.match(html, /<h2 id="链表"/)
  assert.match(html, /<h3 id="_146-lru-缓存"[^>]*><a href="https:\/\/leetcode.cn\/problems\/lru-cache\/"/)
  assert.match(renderNoteSearch(sample, { relativePath }, md), /href="#_146-lru-缓存"/)
  assert.deepEqual(ids(md.parse(sample, { relativePath: 'notes/力扣刷题/csp刷题.md' }), 'h2'), ['_146-lru-缓存'])
})
