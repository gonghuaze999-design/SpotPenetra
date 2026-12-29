import { useEffect, useState } from 'react'
import { disableUser, enableUser, listUsers, type UserInfo } from '../api'

const STATUS_LABEL: Record<string, string> = { pending: '待审批', approved: '正常', disabled: '停用', rejected: '已拒绝' }
const STATUS_COLOR: Record<string, string> = { pending: '#fbbf24', approved: '#34d399', disabled: '#f87171', rejected: '#f87171' }

export default function UsersPanel({ onClose }: { onClose: () => void }) {
  const [users, setUsers] = useState<UserInfo[]>([])

  const refresh = async () => setUsers(await listUsers())
  useEffect(() => { refresh() }, [])

  return (
    <div className="overlay">
      <div className="panel" style={{ width: 560 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <b>用户管理</b>
          <button className="ghost" onClick={onClose}>关闭</button>
        </div>

        {users.map((u) => (
          <div key={u.id} style={{ border: '1px solid var(--hairline)', borderRadius: 8, padding: 10, marginBottom: 8, background: 'var(--surface)', display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ flex: 1 }}>
              <b className="mono" style={{ fontSize: 13 }}>{u.username}</b>
              <div className="muted" style={{ fontSize: 12 }}>{u.phone || '无手机号'}{u.role === 'admin' ? ' · 管理员' : ''}</div>
            </div>
            <span style={{ fontSize: 11, color: STATUS_COLOR[u.status ?? 'pending'] }}>{STATUS_LABEL[u.status ?? 'pending']}</span>
            {u.role !== 'admin' && (
              <div style={{ display: 'flex', gap: 6 }}>
                {u.status === 'disabled' ? (
                  <button className="primary" style={{ padding: '4px 10px', fontSize: 12 }} onClick={async () => { await enableUser(u.id); refresh() }}>启用</button>
                ) : (
                  <button className="danger" style={{ padding: '4px 10px', fontSize: 12 }} onClick={async () => { await disableUser(u.id); refresh() }}>停用</button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
