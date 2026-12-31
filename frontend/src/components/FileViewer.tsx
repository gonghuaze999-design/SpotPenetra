import { useEffect, useRef, useState } from 'react'
import { renderAsync } from 'docx-preview'
import { getFileBlob, getFileText } from '../api'

interface Props {
  fileId: string
  name: string
  onClose: () => void
}

export default function FileViewer({ fileId, name, onClose }: Props) {
  const [url, setUrl] = useState<string | null>(null)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [text, setText] = useState<string | null>(null)
  const [docxError, setDocxError] = useState('')
  const docxRef = useRef<HTMLDivElement>(null)

  const lower = name.toLowerCase()
  const isImage = /\.(png|jpe?g|webp|gif|bmp)$/i.test(lower)
  const isPdf = lower.endsWith('.pdf')
  const isDocx = lower.endsWith('.docx')
  const isDoc = lower.endsWith('.doc')

  useEffect(() => {
    let objUrl: string | null = null
    getFileBlob(fileId).then((b) => {
      if (b) {
        setBlob(b)
        objUrl = URL.createObjectURL(b)
        setUrl(objUrl)
      }
    })
    if (isDoc) getFileText(fileId).then(setText)
    return () => { if (objUrl) URL.revokeObjectURL(objUrl) }
  }, [fileId, isDoc])

  useEffect(() => {
    if (isDocx && blob && docxRef.current) {
      renderAsync(blob, docxRef.current, undefined, { inWrapper: true, ignoreWidth: false, ignoreHeight: false, useBase64URL: false })
        .catch((e) => setDocxError(String(e?.message || e)))
    }
  }, [isDocx, blob])

  return (
    <div className="overlay">
      <div className="panel" style={{ width: 920 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <b className="mono" style={{ fontSize: 14 }}>{name}</b>
          <div style={{ display: 'flex', gap: 8 }}>
            {url && <a href={url} download={name}><button>⬇ 下载</button></a>}
            <button className="ghost btn-sm" onClick={onClose}>关闭</button>
          </div>
        </div>

        {isImage && url ? (
          <img src={url} alt={name} style={{ maxWidth: '100%', maxHeight: '75vh', borderRadius: 8, display: 'block', margin: '0 auto' }} />
        ) : isPdf && url ? (
          <iframe src={url} title={name} style={{ width: '100%', height: '75vh', border: 'none', borderRadius: 8, background: '#fff' }} />
        ) : isDocx ? (
          docxError ? (
            <div className="muted">docx 渲染失败：{docxError}。请点「下载」查看原件。</div>
          ) : (
            <div ref={docxRef} style={{ maxHeight: '75vh', overflow: 'auto', background: '#fff', padding: 20, borderRadius: 8 }} />
          )
        ) : isDoc ? (
          text !== null ? (
            <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: '75vh', overflow: 'auto', background: '#0c1119', border: '1px solid var(--hairline)', padding: 16, borderRadius: 8, fontSize: 13, lineHeight: 1.7, color: 'var(--text-hi)', margin: 0 }}>{text || '（未提取到文本，请下载查看）'}</pre>
          ) : <div className="muted">加载中…</div>
        ) : url ? (
          <div className="muted">该格式无法在线预览，请点「下载」查看。</div>
        ) : (
          <div className="muted">加载中…</div>
        )}
      </div>
    </div>
  )
}
