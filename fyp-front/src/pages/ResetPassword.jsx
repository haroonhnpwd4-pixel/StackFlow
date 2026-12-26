import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Eye, EyeOff, Lock, MailQuestion } from 'lucide-react'
import LoadingScreen from '../components/common/LoadingScreen.jsx'
import ToastMessage from '../components/common/ToastMessage.jsx'
import { useAuth } from '../context/useAuth.js'
import { resetPassword } from '../api/profile.js'

function getErrorMessage(error) {
  const detail = error.response?.data?.detail
  const hint = error.response?.data?.hint

  if (Array.isArray(detail)) {
    return detail.map((item) => item.msg).join(' ')
  }

  if (detail) {
    return hint ? `${detail} ${hint}` : detail
  }

  if (error.code === 'ERR_NETWORK') {
    return 'Cannot reach the backend. Make sure FastAPI is running on localhost:8000.'
  }

  return 'Password reset failed. Please try again.'
}

function ResetPassword() {
  const { initializing, isAuthenticated } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({
    new_password: '',
    confirm_password: '',
  })
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

  const handleChange = (event) => {
    setForm((current) => ({
      ...current,
      [event.target.name]: event.target.value,
    }))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setStatus('')
    setSubmitting(true)

    if (form.new_password !== form.confirm_password) {
      setError('Passwords do not match.')
      setSubmitting(false)
      return
    }

    try {
      const response = await resetPassword({
        new_password: form.new_password,
      })
      setStatus(response.message)
    } catch (caughtError) {
      setError(getErrorMessage(caughtError))
    } finally {
      setSubmitting(false)
    }
  }

  if (initializing) {
    return <LoadingScreen />
  }

  if (!isAuthenticated) {
    return (
      <main className="auth-page">
        <section className="auth-panel" aria-labelledby="reset-heading">
          <span className="eyebrow">Reset your password</span>
          <h1 id="reset-heading">Reset password</h1>
          <p>Open the password reset link from your email to continue.</p>
          <p className="auth-switch">
            <Link to="/login">Return to sign in</Link>
          </p>
        </section>
      </main>
    )
  }

  return (
    <main className="auth-page">
      <section className="auth-panel" aria-labelledby="reset-heading">
        {!status ? (
          <>
            <span className="eyebrow">Reset your password</span>
            <h1 id="reset-heading">Reset password</h1>
            <MailQuestion size={32} />
            <p>Enter a new password for your StackFlow account.</p>

            <ToastMessage message={error} onClose={() => setError('')} />

            <form className="auth-form" onSubmit={handleSubmit}>
              <div>
                <label className="form-label" htmlFor="new_password">
                  New password
                </label>
                <div className="password-field">
                  <input
                    autoComplete="new-password"
                    className="form-control"
                    id="new_password"
                    maxLength={128}
                    minLength={8}
                    name="new_password"
                    onChange={handleChange}
                    placeholder="••••••••"
                    required
                    type={showPassword ? 'text' : 'password'}
                    value={form.new_password}
                  />
                  <button
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="password-toggle"
                    onClick={() => setShowPassword((current) => !current)}
                    type="button"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div>
                <label className="form-label" htmlFor="confirm_password">
                  Confirm password
                </label>
                <div className="password-field">
                  <input
                    autoComplete="new-password"
                    className="form-control"
                    id="confirm_password"
                    maxLength={128}
                    minLength={8}
                    name="confirm_password"
                    onChange={handleChange}
                    placeholder="••••••••"
                    required
                    type={showPassword ? 'text' : 'password'}
                    value={form.confirm_password}
                  />
                  <button
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="password-toggle"
                    onClick={() => setShowPassword((current) => !current)}
                    type="button"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <button
                className="btn btn-primary w-100"
                disabled={submitting}
                type="submit"
              >
                <Lock size={18} />
                {submitting ? 'Resetting...' : 'Reset password'}
              </button>
            </form>

            <p className="auth-switch">
              Remember your password? <Link to="/login">Sign in</Link>
            </p>
          </>
        ) : (
          <>
            <span className="eyebrow">Password reset</span>
            <h1 id="reset-heading">Password reset</h1>
            <Lock size={48} />
            <ToastMessage message={status} onClose={() => setStatus('')} variant="success" />
            <p>Your password has been reset successfully.</p>
            <button
              className="btn btn-primary w-100"
              onClick={() => navigate('/login', { replace: true })}
              type="button"
            >
              Go to sign in
            </button>
          </>
        )}
      </section>
    </main>
  )
}

export default ResetPassword
