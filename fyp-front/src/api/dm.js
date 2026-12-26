import api from './axios.js'

export async function listDmUsers(query = '', includeSelf = false, limit = 25) {
  const response = await api.get('/dm/users', {
    params: { q: query, include_self: includeSelf, limit },
  })
  return response.data
}

export async function createDmThread(userId) {
  const response = await api.post('/dm/threads', { user_id: userId })
  return response.data
}

export async function listDmThreads() {
  const response = await api.get('/dm/threads')
  return response.data
}

export async function deleteDmThread(threadId) {
  await api.delete(`/dm/threads/${threadId}`)
}

export async function listDmMessages(threadId, beforeId) {
  const response = await api.get(`/dm/threads/${threadId}/messages`, {
    params: beforeId ? { before_id: beforeId } : undefined,
  })
  return response.data
}

export async function sendDmMessage(threadId, content, replyToId, forwardedFromId) {
  const response = await api.post(`/dm/threads/${threadId}/messages`, {
    content,
    reply_to_id: replyToId,
    forwarded_from_id: forwardedFromId,
  })
  return response.data
}

export async function editDmMessage(threadId, messageId, content) {
  const response = await api.patch(
    `/dm/threads/${threadId}/messages/${messageId}`,
    { content },
  )
  return response.data
}

export async function deleteDmMessage(threadId, messageId, forEveryone = false) {
  await api.delete(`/dm/threads/${threadId}/messages/${messageId}`, {
    params: { for_everyone: forEveryone },
  })
}

export async function sendDmAttachment(threadId, file, kind = 'attachment', durationSeconds) {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('kind', kind)
  if (durationSeconds !== undefined) {
    formData.append('voice_duration_seconds', String(durationSeconds))
  }

  const response = await api.post(`/dm/threads/${threadId}/attachments`, formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  })
  return response.data
}

export async function downloadDmAttachment(threadId, messageId) {
  const response = await api.get(
    `/dm/threads/${threadId}/messages/${messageId}/attachment`,
    { responseType: 'blob' },
  )
  return response.data
}