const test = require('node:test');
const assert = require('node:assert/strict');

test(
    'Ollama suggestions preserve drafts until selection and isolate nested dialog Escape',
    { skip: !process.env.AI_ANALYSIS_BROWSER_TEST },
    async () => {
        const { chromium } = require('playwright');
        const browser = await chromium.launch({ channel: 'chrome' });
        try {
            for (const width of [1440, 390]) {
                const page = await browser.newPage({
                    viewport: { width, height: width === 390 ? 844 : 900 }
                });
                const requests = [];
                let release;
                const delay = new Promise((resolve) => {
                    release = resolve;
                });
                await page.route('**/api/**', async (route) => {
                    const req = route.request();
                    const path = new URL(req.url()).pathname;
                    const send = (json, status = 200) => route.fulfill({ json, status });
                    if (path === '/api/auth/session')
                        return send({ user: { id: '1', name: 'Editor', role: 'editor' } });
                    if (path === '/api/workspace' && req.method() === 'GET')
                        return send({ mode: 'demo', version: 1 });
                    if (path === '/api/social/accounts')
                        return send({ accounts: [], providers: [] });
                    if (path === '/api/ai/suggestions') {
                        requests.push(req.postDataJSON());
                        if (requests.length === 1) {
                            await delay;
                            return send({ error: 'Ollama chưa chạy.' }, 503);
                        }
                        return send({
                            model: 'local-test',
                            choices: [
                                { title: 'Một', text: 'Mẫu một' },
                                { title: 'Hai', text: 'Mẫu hai' }
                            ]
                        });
                    }
                    if (req.method() !== 'GET') requests.push(path);
                    return send({ items: [], counts: { pending: 0 } });
                });
                await page.goto(
                    (process.env.AI_ANALYSIS_BROWSER_URL || 'http://127.0.0.1:5174') + '/#campaigns'
                );
                const button = (name) => page.getByRole('button', { name, exact: true }).first();
                await button('Tạo chiến dịch').click();
                const name = page.getByLabel('Tên chiến dịch', { exact: true });
                await name.fill('Tên đang soạn');
                const trigger = button('Gợi ý nội dung bằng AI');
                await trigger.click();
                for (const label of [
                    'Mục tiêu',
                    'Sản phẩm hoặc dịch vụ',
                    'Đối tượng',
                    'Thông điệp mong muốn'
                ])
                    await page.getByLabel(label, { exact: true }).fill(label);
                await button('Tạo gợi ý').click();
                try {
                    await button('Đang tạo gợi ý…').waitFor();
                    assert.ok(await button('Đang tạo gợi ý…').isDisabled());
                } finally {
                    release();
                }
                await page.getByText(/Tính năng này tạm thời chưa sẵn sàng/).waitFor();
                assert.equal(await name.inputValue(), 'Tên đang soạn');
                await button('Tạo gợi ý').click();
                await page.getByRole('radio').last().check();
                await page.keyboard.press('Escape');
                await page.locator('.writing-dialog').waitFor({ state: 'hidden' });
                assert.ok(await trigger.evaluate((el) => el === document.activeElement));
                assert.equal(await name.inputValue(), 'Tên đang soạn');
                await trigger.click();
                await button('Dùng nội dung này').click();
                assert.equal(await name.inputValue(), 'Hai');
                assert.equal(
                    await page.getByLabel('Nội dung chiến dịch', { exact: true }).inputValue(),
                    'Mẫu hai'
                );
                assert.deepEqual(
                    requests.map((r) => r.kind),
                    ['campaign', 'campaign']
                );
                assert.equal(
                    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
                    true
                );
                await page.close();
            }
        } finally {
            await browser.close();
        }
    }
);
