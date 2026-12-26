import api from './axios.js'

export async function listChannels() {
  const response = await api.get('/channels')
  return response.data
}

export async function createChannel(name, description) {
  const response = await api.post('/channels', { name, description })
  return response.data
}

export async function deleteChannel(channelId) {
  await api.delete(`/channels/${channelId}`)
}

export async function listChannelMessages(channelId) {
  const response = await api.get(`/channels/${channelId}/messages`)
  return response.data
}

export async function sendChannelMessage(
  channelId,
  content,
  replyToId,
  forwardedFromId,
) {
  const response = await api.post(`/channels/${channelId}/messages`, {
    content,
    reply_to_id: replyToId,
    forwarded_from_id: forwardedFromId,
  })
  return response.data
}

export async function editChannelMessage(channelId, messageId, content) {
  const response = await api.patch(
    `/channels/${channelId}/messages/${messageId}`,
    { content },
  )
  return response.data
}

export async function deleteChannelMessage(channelId, messageId, forEveryone = false) {
  await api.delete(`/channels/${channelId}/messages/${messageId}`, {
    params: { for_everyone: forEveryone },
  })
}

export async function listChannelMembers(channelId) {
  const response = await api.get(`/channels/${channelId}/members`)
  return response.data
}

export async function addChannelMember(channelId, userId) {
  const response = await api.post(`/channels/${channelId}/members`, {
    user_id: userId,
  })
  return response.data
}
