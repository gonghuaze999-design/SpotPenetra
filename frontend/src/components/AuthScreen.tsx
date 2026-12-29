import { useState } from 'react'
import { login, register, type UserInfo } from '../api'

export default function AuthScreen({ onAuthed }: { onAuthed: (u: UserInfo) => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [phone, setPhone] = useState('')
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setBusy(true); setErr(''); setMsg('')
    try {
      if (mode === 'login') {
        onAuthed(await login(username, password))
      } else {
        if (!/^\d{11}$/.test(phone.trim())) {
          setErr('手机号须为 11 位数字')
          return
        }
        await register(username, password, phone)
        setMsg('注册成功，请登录')
        setMode('login')
      }
    } catch (e: any) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: 'min(360px, 92vw)', background: 'var(--surface)', border: '1px solid var(--hairline)', borderRadius: 14, padding: 28 }}>
        <div className="brand" style={{ fontSize: 20, marginBottom: 6 }}>SpotPenetra</div>
        <div className="muted" style={{ fontSize: 12, marginBottom: 20 }}>算力现货货源甄别系统</div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
          <button className={mode === 'login' ? 'primary' : ''} style={{ flex: 1 }} onClick={() => { setMode('login'); setErr(''); setMsg('') }}>登录</button>
          <button className={mode === 'register' ? 'primary' : ''} style={{ flex: 1 }} onClick={() => { setMode('register'); setErr(''); setMsg('') }}>注册</button>
        </div>

        <input type="text" placeholder="用户名" value={username} onChange={(e) => setUsername(e.target.value)} style={{ width: '100%', marginBottom: 10 }} />
        <input type="password" placeholder="密码" value={password} onChange={(e) => setPassword(e.target.value)} style={{ width: '100%', marginBottom: 10 }} />
        {mode === 'register' && (
          <input type="text" placeholder="手机号码" value={phone} onChange={(e) => setPhone(e.target.value)} style={{ width: '100%', marginBottom: 10 }} />
        )}

        {err && <div style={{ color: 'var(--red)', fontSize: 12, marginBottom: 10 }}>{err}</div>}
        {msg && <div style={{ color: 'var(--accent)', fontSize: 12, marginBottom: 10 }}>{msg}</div>}

        <button className="primary" style={{ width: '100%' }} onClick={submit} disabled={busy}>
          {busy ? '提交中…' : mode === 'login' ? '登录' : '注册'}
        </button>
      </div>
    </div>
  )
}
