import client from './client'
import type { Checklist, ChecklistDashboardData, ChecklistHistoryDay, ChecklistItemRecurrenceType, ChecklistPollNotif, ChecklistRecurrenceType, ChecklistStatsEntry } from '../types'

export interface ChecklistItemPayload {
  text: string
  recurrence_type?: ChecklistItemRecurrenceType
  recurrence_days?: number[] | null
  send_hour?: number | null
  weekly_goal?: number | null
}

export interface CreateChecklistPayload {
  name?: string
  send_time?: number
  reminder_hour?: number | null
  timezone?: string
  recurrence_type?: ChecklistRecurrenceType
  recurrence_days?: number[]
  items: ChecklistItemPayload[]
}

export interface UpdateChecklistPayload {
  name?: string
  send_time?: number
  reminder_hour?: number | null
  timezone?: string
  recurrence_type?: ChecklistRecurrenceType
  recurrence_days?: number[] | null
  items?: ChecklistItemPayload[]
  is_active?: boolean
}

export const checklistsApi = {
  get: async (): Promise<Checklist[]> => {
    const res = await client.get<Checklist[]>('/checklists')
    return res.data
  },

  create: async (payload: CreateChecklistPayload): Promise<Checklist> => {
    const res = await client.post<Checklist>('/checklists', payload)
    return res.data
  },

  duplicate: async (id: string): Promise<Checklist> => {
    const res = await client.post<Checklist>(`/checklists/${id}/duplicate`)
    return res.data
  },

  update: async (id: string, payload: UpdateChecklistPayload): Promise<Checklist> => {
    const res = await client.put<Checklist>(`/checklists/${id}`, payload)
    return res.data
  },

  delete: async (id: string): Promise<void> => {
    await client.delete(`/checklists/${id}`)
  },

  clearHistory: async (id: string): Promise<{ deleted: number }> => {
    const res = await client.delete<{ deleted: number }>(`/checklists/${id}/history`)
    return res.data
  },

  dashboard: async (checklistId?: string): Promise<ChecklistDashboardData> => {
    const res = await client.get<ChecklistDashboardData>('/checklists/dashboard', {
      params: checklistId ? { checklistId } : undefined,
    })
    return res.data
  },

  // Histórico de 12 semanas de todos os checklists, indexado por checklist_id
  history: async (): Promise<Record<string, ChecklistHistoryDay[]>> => {
    const res = await client.get<Record<string, ChecklistHistoryDay[]>>('/checklists/history')
    return res.data
  },

  stats: async (): Promise<ChecklistStatsEntry[]> => {
    const res = await client.get<ChecklistStatsEntry[]>('/checklists/stats')
    return res.data
  },

  // Retoma checklist pausado; com sendNow já manda a enquete de hoje.
  // sent diz se a enquete de hoje está no WhatsApp; sendError, se o envio falhou
  // (a retomada vale mesmo assim).
  resume: async (id: string, sendNow: boolean): Promise<{ checklist: Checklist; sent: boolean; sendError: string | null }> => {
    const res = await client.post(`/checklists/${id}/resume`, { sendNow })
    return res.data
  },

  // Manda o que já deveria ter saído hoje (ou o próximo horário). sent = 0 quando
  // não havia o que mandar, com o motivo em reason; force reenvia tudo de hoje.
  sendNow: async (force = false, checklistId?: string): Promise<{ sent: number; reason: string | null }> => {
    const res = await client.post('/checklists/send-now', { force, checklistId })
    return res.data
  },

  markToday: async (checklistId: string, itemText: string): Promise<{
    items: string[]
    selected_options: string[]
    completed_count: number
    total_count: number
    completion_pct: number
    status: 'sent' | 'completed'
  }> => {
    const res = await client.post(`/checklists/${checklistId}/today/mark`, { itemText })
    return res.data
  },

  polls: async (params: {
    upcoming?: boolean
    history?: boolean
  }): Promise<ChecklistPollNotif[]> => {
    const res = await client.get<ChecklistPollNotif[]>('/checklists/polls', { params })
    return res.data
  },
}
