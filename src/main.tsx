import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { PrivyProvider } from '@privy-io/react-auth'
import { WagmiProvider } from '@privy-io/wagmi'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MotionConfig } from 'framer-motion'
import { Toaster } from 'sonner'
import { activeWallet, config, privyAppId, privyConfig } from './config'
import App from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import { SessionProvider } from './components/Session'
import { installShareSync } from './lib/share'
import '@fontsource-variable/manrope'
import '@fontsource-variable/hanken-grotesk'
import '@fontsource-variable/jetbrains-mono'
import './index.css'

const queryClient = new QueryClient()
installShareSync()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <PrivyProvider appId={privyAppId} config={privyConfig}>
          <QueryClientProvider client={queryClient}>
            <WagmiProvider config={config} setActiveWalletForWagmi={activeWallet}>
              <SessionProvider>
                <App />
              </SessionProvider>
            </WagmiProvider>
          </QueryClientProvider>
        </PrivyProvider>
        <Toaster position="top-center" theme="dark" toastOptions={{
          style: { background: '#201e2c', color: '#faf9ff', border: '1px solid #39354c',
            borderRadius: '14px', fontFamily: 'inherit', fontSize: '14px' },
        }} />
      </MotionConfig>
    </ErrorBoundary>
  </StrictMode>,
)
