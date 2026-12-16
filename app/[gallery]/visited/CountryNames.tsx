'use client'

import { useState } from 'react'
import Button from '@mui/joy/Button'
import styles from './styles.module.css'

export default function CountryNames({ names }: { names: string }) {
  const [status, setStatus] = useState('')

  async function copyNames() {
    try {
      await navigator.clipboard.writeText(names)
      setStatus('Copied')
    } catch {
      setStatus('Select the list above and copy it manually.')
    }
  }

  return (
    <>
      <p className={styles.names}>{names}</p>
      <Button size="sm" variant="outlined" onClick={copyNames}>Copy countries</Button>
      <span role="status" className={styles.copyStatus}>{status}</span>
    </>
  )
}
