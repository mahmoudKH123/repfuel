import { beforeEach, describe, expect, it, vi } from 'vitest'

const saveReport = vi.fn()
let native = true
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => native, isPluginAvailable: () => true },
  registerPlugin: () => ({ saveReport }),
}))
vi.stubGlobal('FileReader', class {
  result = ''
  onload = () => {}
  readAsDataURL(f: Blob) { void f.arrayBuffer().then((b) => { this.result = `data:${f.type};base64,${btoa(String.fromCharCode(...new Uint8Array(b)))}`; this.onload() }) }
})

const { keepReport } = await import('./backupFolder')
const file = new File(['report'], 'RepFuel report.png', { type: 'image/png' })

describe('a copy of every report sent', () => {
  beforeEach(() => { native = true; saveReport.mockReset() })

  it('hands over the same file and says where it went', async () => {
    saveReport.mockResolvedValue({ name: 'RepFuel report.png', folder: 'RepFuel › Reports' })
    expect(await keepReport(file)).toBe('Saved in RepFuel › Reports')
    const sent = saveReport.mock.calls[0][0]
    expect(sent.name).toBe('RepFuel report.png')
    expect(atob(sent.data)).toBe('report')
  })

  it('says so when no copy was saved', async () => {
    saveReport.mockResolvedValue({})
    expect(await keepReport(file)).toContain('No copy saved')
    saveReport.mockRejectedValue(new Error('The report was not saved: no space.'))
    expect(await keepReport(file)).toBe('The report was not saved: no space.')
  })

  it('does nothing in a browser', async () => {
    native = false
    expect(await keepReport(file)).toBe('')
    expect(saveReport).not.toHaveBeenCalled()
  })
})
