// Keep the study plan order independent of the order in the synced notebook.
const topics = [
  ['哈希', [1, 49, 128]],
  ['双指针', [283, 11, 15, 42]],
  ['滑动窗口', [3, 438]],
  ['子串', [560, 239, 76]],
  ['普通数组', [53, 56, 189, 238, 41]],
  ['矩阵', [73, 54, 48, 240]],
  ['链表', [160, 206, 234, 141, 142, 21, 2, 19, 24, 25, 138, 148, 23, 146]],
  ['二叉树', [94, 104, 226, 101, 543, 102, 108, 98, 230, 199, 114, 105, 437, 236, 124]],
  ['图论', [200, 994, 207, 208]],
  ['回溯', [46, 78, 17, 39, 22, 79, 131, 51]],
  ['二分查找', [35, 74, 34, 33, 153, 4]],
  ['栈', [20, 155, 394, 739, 84]],
  ['堆', [215, 347, 295]],
  ['贪心算法', [121, 55, 45, 763]],
  ['动态规划', [70, 118, 198, 279, 322, 139, 300, 152, 416, 32]],
  ['多维动态规划', [62, 64, 5, 1143, 72]],
  ['技巧', [136, 169, 75, 31, 287]]
]

// The second 124 in the original notes repeats 200's DFS with a different
// explanation. Only merge this exact pattern, keeping both notes and the old ID.
function mergeIslandNotes(questions) {
  const trees = questions.get(124)
  const islands = questions.get(200)?.[0]
  if (trees?.length !== 2 || !islands) return
  const extra = trees[1].slice(3)
  const dfs = islands.find(t => t.type === 'fence')
  if (extra.length !== 4 || extra[0].type !== 'paragraph_open' ||
      extra[3].type !== 'fence' || extra[3].content !== dfs?.content ||
      !dfs.content.includes('numIslands')) return

  extra[0].attrSet('id', '_124-二叉树中的最大路径和-1')
  islands.splice(3, 0, ...extra.slice(0, 3))
  trees.pop()
}

export function hot100Topics(md) {
  md.core.ruler.after('block', 'hot100_topics', state => {
    if (state.env.relativePath !== 'notes/力扣刷题/hot100.md') return

    const questions = new Map()
    const result = []
    let current = result
    for (const [i, token] of state.tokens.entries()) {
      if (token.type === 'heading_open' && token.tag === 'h2' && token.level === 0) {
        const match = state.tokens[i + 1].content.match(/^\[?(\d+)\./)
        if (!match) return // An already grouped notebook needs no transformation.
        const id = Number(match[1])
        if (!questions.has(id)) questions.set(id, [])
        current = []
        questions.get(id).push(current)
      }
      current.push(token)
    }

    mergeIslandNotes(questions)
    for (const [title, ids] of topics) {
      const blocks = ids.flatMap(id => questions.get(id) ?? [])
      if (!blocks.length) continue
      md.block.parse('## ' + title, md, state.env, result)
      for (const block of blocks) {
        for (const token of block) {
          if (token.type === 'heading_open' || token.type === 'heading_close') {
            token.tag = 'h' + Math.min(6, Number(token.tag[1]) + 1)
          }
          result.push(token)
        }
      }
      for (const id of ids) questions.delete(id)
    }
    // Keep any newly added, unclassified problems visible.
    for (const blocks of questions.values()) result.push(...blocks.flat())
    state.tokens = result
  })
}
