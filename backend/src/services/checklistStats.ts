export interface ChecklistItemStat {
  text: string
  marked_count: number
  total_polls: number
  pct: number
}

// Uma enquete enviada, com os itens que fizeram parte dela. `items` nulo é o
// caso legado (enquete anterior à recorrência por item), quando todas as metas
// do checklist eram enviadas — aí o item conta em todas as enquetes.
export interface PollComItens {
  selected: string[]
  items: string[] | null
}

function itemEstavaNaEnquete(text: string, poll: PollComItens): boolean {
  return poll.items === null || poll.items.includes(text)
}

export function computeItemStats(
  itemTexts: string[],
  polls: PollComItens[],
): ChecklistItemStat[] {
  const stats: ChecklistItemStat[] = itemTexts.map((text) => {
    const enquetesDoItem = polls.filter((poll) => itemEstavaNaEnquete(text, poll))
    const markedCount = enquetesDoItem.filter((poll) => poll.selected.includes(text)).length
    const totalPolls = enquetesDoItem.length
    const pct = totalPolls === 0 ? 0 : Math.round((markedCount / totalPolls) * 100)
    return { text, marked_count: markedCount, total_polls: totalPolls, pct }
  })
  return stats.sort((a, b) => b.pct - a.pct)
}

export interface ChecklistItemStreak {
  text: string
  current: number
  best: number
}

export function computeItemStreaks(
  itemTexts: string[],
  pollsSelectedOptionsChronological: PollComItens[],
): ChecklistItemStreak[] {
  return itemTexts.map((text) => {
    let current = 0
    let best = 0
    for (const poll of pollsSelectedOptionsChronological) {
      // Dia em que a meta não entrou na enquete não conta nem quebra sequência.
      if (!itemEstavaNaEnquete(text, poll)) continue
      if (poll.selected.includes(text)) {
        current += 1
        best = Math.max(best, current)
      } else {
        current = 0
      }
    }
    return { text, current, best }
  })
}
