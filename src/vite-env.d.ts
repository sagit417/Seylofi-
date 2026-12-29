/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_PRIVY_APP_ID?: string
  readonly VITE_WALLETCONNECT_PROJECT_ID?: string
  readonly VITE_POLYGON_AMOY_RPC?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
