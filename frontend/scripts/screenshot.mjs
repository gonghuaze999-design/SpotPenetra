import puppeteer from 'puppeteer-core'
import fs from 'fs'

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const BASE = 'http://127.0.0.1:5173'
const OUT = 'public/manual'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

fs.mkdirSync(OUT, { recursive: true })

async function clickText(page, txt) {
  return page.evaluate((t) => {
    const els = [...document.querySelectorAll('button')]
    const el = els.find((e) => e.textContent.trim().includes(t))
    if (el) { el.click(); return true }
    return false
  }, txt)
}

async function clickNode(page) {
  return page.evaluate(() => {
    const g = document.querySelector('svg g[style*="cursor"]')
    if (g) { g.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true }
    return false
  })
}

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new',
  args: ['--no-sandbox', '--disable-gpu', '--hide-scrollbars'],
})
const page = await browser.newPage()
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 })

// 1. 登录页
await page.goto(BASE, { waitUntil: 'networkidle0' })
await wait(1200)
await page.screenshot({ path: `${OUT}/01-login.png` })

// 2. 登录
await page.type('input[type="text"]', 'admin')
await page.type('input[type="password"]', 'mcfly1201')
await page.$$eval('button.primary', (btns) => btns[btns.length - 1].click())
await page.waitForSelector('.topbar', { timeout: 15000 })
await wait(2000)
await page.screenshot({ path: `${OUT}/02-timeline.png` })

// 3. 填报页
await clickText(page, '新货源')
await wait(1200)
await page.screenshot({ path: `${OUT}/03-form.png` })
await clickText(page, '返回')
await wait(800)

// 4. 详情抽屉（点节点）
await clickNode(page)
await wait(1200)
await page.screenshot({ path: `${OUT}/04-detail.png` })

// 5. 血缘树
await clickText(page, '血缘树')
await wait(1200)
await page.screenshot({ path: `${OUT}/05-lineage.png` })
await clickText(page, '关闭')
await wait(600)

// 6. Penetra 穿透
await clickText(page, 'Penetra')
await wait(2500)
await page.screenshot({ path: `${OUT}/06-penetra.png` })
await clickText(page, '关闭')
await wait(600)
await clickText(page, '×')  // 关闭抽屉
await wait(600)

// 7. 风险预警
await clickText(page, '风险')
await wait(1200)
await page.screenshot({ path: `${OUT}/07-risks.png` })
await clickText(page, '关闭')
await wait(600)

// 8. 用户管理（在「更多」菜单里）
await clickText(page, '更多')
await wait(500)
await clickText(page, '用户管理')
await wait(1200)
await page.screenshot({ path: `${OUT}/08-users.png` })
await clickText(page, '关闭')
await wait(600)

// 9. 数据范围切换（admin 我的/全部）
await clickText(page, '全部')
await wait(1500)
await page.screenshot({ path: `${OUT}/09-scope.png` })
await clickText(page, '我的')
await wait(800)

// 10. 移动端主页
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 })
await page.reload({ waitUntil: 'networkidle0' })
await wait(2200)
await page.screenshot({ path: `${OUT}/10-mobile.png` })

// 11. 移动端筛选抽屉
await clickText(page, '筛选')
await wait(800)
await page.screenshot({ path: `${OUT}/11-mobile-filters.png` })

await browser.close()
console.log('截图完成')
