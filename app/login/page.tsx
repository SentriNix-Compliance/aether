'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const supabase = createClient()

  async function handleSignUp() {
    setLoading(true)
    const { error } = await supabase.auth.signUp({ email, password })
    setMessage(error ? error.message : 'Check your email to confirm your account')
    setLoading(false)
  }

  async function handleSignIn() {
    setLoading(true)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      setMessage(error.message)
    } else {
      window.location.href = '/'
    }
    setLoading(false)
  }

  return (
    <div className="min-h-screen bg-[#fafbfc] flex items-center justify-center px-4">
      <div className="w-full max-w-[400px]">
        <div className="text-center mb-10">
          <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 mb-4">
            <div className="w-2.5 h-2.5 bg-white rounded-full" />
          </div>
          <h1 className="text-2xl font-semibold text-neutral-900 tracking-tight">Aether</h1>
          <p className="text-neutral-500 mt-1.5 text-sm">AI agents that do the work</p>
        </div>

        <div className="bg-white border border-neutral-200 rounded-2xl p-7 shadow-sm">
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-neutral-700 mb-1.5">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full border border-neutral-300 rounded-lg px-3.5 py-2.5 text-neutral-900 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                placeholder="you@company.com"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-700 mb-1.5">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full border border-neutral-300 rounded-lg px-3.5 py-2.5 text-neutral-900 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                placeholder="••••••••"
              />
            </div>

            <button
              onClick={handleSignIn}
              disabled={loading}
              className="w-full bg-neutral-900 text-white font-medium rounded-lg py-2.5 hover:bg-neutral-800 transition disabled:opacity-50"
            >
              {loading ? 'Signing in...' : 'Continue'}
            </button>

            <button
              onClick={handleSignUp}
              disabled={loading}
              className="w-full text-neutral-600 text-sm font-medium py-2 hover:text-neutral-900 transition"
            >
              Create an account
            </button>

            {message && (
              <p className="text-sm text-neutral-500 text-center">{message}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}