import api from './axios.js'

export async function updateProfile(payload) {
  const response = await api.patch('/auth/me', payload)
  return response.data
}

export async function updateProfilePicture(file) {
  const formData = new FormData()
  formData.append('file', file)
  const response = await api.post('/auth/me/profile-picture', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return response.data
}

export async function deleteProfilePicture() {
  const response = await api.delete('/auth/me/profile-picture')
  return response.data
}

export async function changePassword(payload) {
  const response = await api.post('/auth/change-password', payload)
  return response.data
}

export async function requestPasswordReset(payload) {
  const response = await api.post('/auth/forgot-password', payload)
  return response.data
}

export async function verifyEmail(payload) {
  const response = await api.post('/auth/verify-email', payload)
  return response.data
}

export async function resendVerification(payload) {
  const response = await api.post('/auth/resend-verification', payload)
  return response.data
}

export async function resetPassword(payload) {
  const refreshToken = localStorage.getItem('devnexus_refresh_token')
  const response = await api.post('/auth/reset-password', {
    ...payload,
    refresh_token: refreshToken,
  })
  return response.data
}
