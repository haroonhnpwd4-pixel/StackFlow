import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Mail, MailCheck } from 'lucide-react'
import LoadingScreen from '../components/common/LoadingScreen.jsx'
import ToastMessage from '../components/common/ToastMessage.jsx'
import { resendVerification } from '../api/profile.js'
import { useAuth } from '../context/useAuth.js'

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

  return 'Verification failed. Please try again.'
}

function VerifyEmail() {
  const { initializing, isAuthenticated } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [sendingResend, setSendingResend] = useState(false)

  const handleResend = async () => {
    if (!email) {
      setError('Enter your email to resend the verification link.')
      return
    }

    setSendingResend(true)
    try {
      const response = await resendVerification({ email })
      setStatus(response.message)
      setError('')
    } catch (caughtError) {
      setError(getErrorMessage(caughtError))
    } finally {
      setSendingResend(false)
    }
  }

  if (initializing) {
    return <LoadingScreen />
  }

  if (isAuthenticated) {
    return (
      <main className="auth-page">
        <section className="auth-panel" aria-labelledby="verified-heading">
          <span className="eyebrow">Account verified</span>
          <h1 id="verified-heading">Email verified</h1>
          <MailCheck size={48} />
          <p>
            Your email address has been verified. You can now sign in to StackFlow.
          </p>
          <button
            className="btn btn-primary w-100"
            onClick={() => navigate('/login', { replace: true })}
            type="button"
          >
            Go to sign in
          </button>
        </section>
      </main>
    )
  }

  return (
    <main className="auth-page">
      <section className="auth-panel" aria-labelledby="verify-heading">
        <span className="eyebrow">Verify your email</span>
        <h1 id="verify-heading">Verify email</h1>
        <p>
          Click the link in your email to activate your StackFlow account.
        </p>

        <ToastMessage message={error} onClose={() => setError('')} />
        {status && (
          <ToastMessage message={status} onClose={() => setStatus('')} variant="success" />
        )}

        <div>
          <label className="form-label" htmlFor="email">
            Email address
          </label>
          <input
            autoComplete="email"
            className="form-control"
            id="email"
            name="email"
            onChange={(event) => setEmail(event.target.value)}
            placeholder="user@example.com"
            required
            type="email"
            value={email}
          />
        </div>
        <button
          className="btn btn-primary w-100"
          disabled={sendingResend}
          onClick={handleResend}
          type="button"
        >
          {sendingResend ? 'Sending...' : 'Resend verification email'}
        </button>

        <p className="auth-switch">
          Already verified? <Link to="/login">Sign in</Link>
        </p>
      </section>
    </main>
  )
}

export default VerifyEmail
