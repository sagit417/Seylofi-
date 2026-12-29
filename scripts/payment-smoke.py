"""Run after node scripts/smoke-build.mjs with Python Playwright and Chromium. No external requests or signing."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import os
from playwright.sync_api import sync_playwright

dist = Path(__file__).resolve().parents[1] / 'node_modules' / '.smoke-dist'
assert (dist / 'index.html').exists(), 'Run node scripts/smoke-build.mjs first'
server = ThreadingHTTPServer(('127.0.0.1', 0), partial(SimpleHTTPRequestHandler, directory=str(dist)))
Thread(target=server.serve_forever, daemon=True).start()
origin = f'http://127.0.0.1:{server.server_port}/'
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'), args=['--disable-gpu'])
    # Exercise the real SDK bundle too, when available. A fixture alone cannot detect
    # dependency ordering failures caused by the production build.
    production = Path(__file__).resolve().parents[1] / 'dist'
    if (production / 'index.html').exists():
        live = ThreadingHTTPServer(('127.0.0.1', 0), partial(SimpleHTTPRequestHandler, directory=str(production)))
        Thread(target=live.serve_forever, daemon=True).start()
        url = f'http://127.0.0.1:{live.server_port}/'
        page = browser.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(url) else r.abort())
        page.goto(url, wait_until='domcontentloaded')
        page.get_by_label('Amount in USDC').wait_for(timeout=10000)
        # Switch during a nested form animation. The next page must remain visible.
        nav = page.get_by_role('navigation')
        nav.get_by_role('button', name='Gateway').click()
        page.get_by_role('tab', name='Withdraw').click()
        page.locator('main').get_by_text('Connect your wallet to withdraw', exact=False).wait_for()
        nav.get_by_role('button', name='Royalties').click()
        page.get_by_label('Payout pool').wait_for(timeout=5000)
        assert not errors, errors
        page.close()
        live.shutdown()
        print('PASS production startup')
    for width in (390, 1366):
        page = browser.new_page(viewport={'width': width, 'height': 844}, reduced_motion='reduce')
        page.set_default_timeout(10000)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        def rpc(route):
            req = route.request
            if req.url.startswith(origin):
                return route.continue_()
            if req.method!='POST' or 'rpc.testnet.arc.' not in req.url:
                return route.abort()
            def reply(data):
                result = None
                if data['method']=='eth_chainId':
                    result='0x4cef52'
                if data['method']=='eth_call':
                    call=data['params'][0]['data']
                    def word(n):
                        return f'{n:064x}'
                    if call.startswith('0x82ad56cb'):
                        count=int(call[74:138],16)
                        result='0x'+word(32)+word(count)+''.join(word(count*32+i*128) for i in range(count))+(word(1)+word(64)+word(32)+word(1000000000))*count
                    elif call.startswith('0x70a08231'):
                        result='0x'+word(1000000000)
                    elif call.startswith('0xa9059cbb'):
                        result='0x'+word(1)
                return {'jsonrpc':'2.0','id':data['id'],'result':result}
            data=req.post_data_json
            route.fulfill(json=[reply(d) for d in data] if isinstance(data,list) else reply(data))
        page.route('**/*',rpc)
        page.add_init_script("""window.ethereum = {
          isMetaMask:true, on(){}, removeListener(){},
          async request({method,params}) {
            if (method==='eth_sendTransaction') {
              window.mockTransfer = params[0]
              return '0x'+'a'.repeat(64)
            }
            if (method==='eth_chainId') return '0x4cef52'
            if (['eth_accounts','eth_requestAccounts'].includes(method)) return ['0x1111111111111111111111111111111111111111']
            if (method==='wallet_getPermissions') return []
            throw Error(method)
          }
        }
""")
        def tab(name):
            page.get_by_role('navigation',name='Sections').get_by_role('button',name=name).click()
        def select(label, name):
            page.get_by_label(label, exact=True).first.click()
            page.get_by_role('option', name=name).click()
        page.goto(origin)
        page.get_by_label('Amount in USDC').wait_for()
        page.get_by_label('Amount in USDC').fill('5.00')
        assert not page.get_by_text('Wallet balances', exact=True).count()
        page.locator('header').get_by_role('button', name='Connect wallet').click()
        page.get_by_text('Wallet balances', exact=True).wait_for()
        page.get_by_label('Hide balances', exact=True).click()
        assert page.get_by_label('Show balances', exact=True).is_visible()
        page.get_by_label('Show balances', exact=True).click()
        assert page.get_by_label('Amount in USDC').input_value() == '5.00'
        tab('Royalties')
        page.get_by_label('Payout pool').wait_for()
        page.wait_for_timeout(800)
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        page.get_by_label('Payout pool').fill('100.000001')
        review = page.get_by_role('button',name='Review payouts')
        assert review.is_disabled()
        for i in range(3):
            page.get_by_label('Wallet '+str(i+1),exact=True).fill('0x'+str(i+2)*40)
        assert review.is_enabled()
        page.get_by_text('Split equally',exact=True).click()
        assert page.get_by_label('Share 1',exact=True).input_value()=='33.34'
        page.get_by_text('Add recipient',exact=True).click()
        assert review.is_disabled()
        page.get_by_label('Remove recipient 4').click()
        page.get_by_text('Save split',exact=True).click()
        page.reload()
        tab('Royalties')
        assert page.get_by_label('Payout pool').input_value()=='100.000001'
        review.click()
        page.get_by_text('Edit split',exact=True).wait_for()
        assert page.get_by_text('33.340001 USDC',exact=True).count()==1
        page.get_by_text('Edit split',exact=True).click()
        page.get_by_label('Payout pool').fill('1')
        assert review.is_enabled()
        review.click()
        page.get_by_role('button',name='Pay',exact=True).first.click()
        page.wait_for_function('window.mockTransfer !== undefined')
        tx=page.evaluate('window.mockTransfer')
        assert tx['to'].lower()=='0x3600000000000000000000000000000000000000'
        assert tx['data']=='0xa9059cbb'+'0'*24+'2'*40+f'{333400:064x}'
        page.reload()
        tab('Royalties')
        page.locator('.rs-foot').get_by_text('Pending',exact=True).wait_for()
        assert page.get_by_role('button',name='Pay',exact=True).count()==2
        tab('Receive')
        page.get_by_text('Request a payment', exact=True).wait_for()
        select('Token','cirBTC')
        select('Network','Base Sepolia')
        page.get_by_text('Select an available token', exact=False).wait_for()
        copy = page.get_by_text('Copy payment link', exact=True)
        assert copy.is_disabled()
        select('Token','USDC')
        amount = page.get_by_label('Amount in USDC')
        amount.fill('0.0000001')
        page.get_by_text('Correct or clear', exact=False).wait_for()
        assert copy.is_disabled()
        amount.fill('2.75')
        link = page.get_by_text(origin+'?to=', exact=False).inner_text()
        assert copy.is_enabled() and 'chain=84532' in link
        page.goto(link)
        assert page.get_by_label('Amount in USDC').input_value() == '2.75'
        page.get_by_text('This recipient came from a link', exact=False).wait_for()
        for name, marker in {
            'Swap': 'Exchange USDC, EURC and cirBTC',
            'Bridge': 'Move tokens between',
            'Gateway': 'Gateway unified balance',
            'Activity': 'Review transfers',
            'Send': 'Send tokens to a wallet',
        }.items():
            tab(name)
            page.locator('main').get_by_text(marker, exact=False).first.wait_for()
            body = page.locator('body').inner_text()
            assert 'Something went wrong' not in body and len(body)>120, body
        page.locator('header .header-actions > .account-trigger').click()
        page.get_by_role('button', name='Sign out').click()
        page.locator('header').get_by_role('button', name='Connect wallet').wait_for()
        assert not page.get_by_text('Wallet balances', exact=True).count()
        tab('Activity')
        page.get_by_text('Your transaction history', exact=True).wait_for()
        assert not page.get_by_text('Royalty • Studio royalties',exact=True).count()
        assert not errors, errors
        print('PASS',width)
        page.close()
    browser.close()
server.shutdown()
