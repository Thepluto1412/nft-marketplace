import { commonVi } from './vi/common'
import { navVi } from './vi/nav'
import { exploreVi } from './vi/explore'
import { nftVi } from './vi/nft'
import { shopVi } from './vi/shop'
import { accountVi } from './vi/account'
import { authVi } from './vi/auth'
import { supportVi } from './vi/support'
import { errorsVi } from './vi/errors'

import { commonEn } from './en/common'
import { navEn } from './en/nav'
import { exploreEn } from './en/explore'
import { nftEn } from './en/nft'
import { shopEn } from './en/shop'
import { accountEn } from './en/account'
import { authEn } from './en/auth'
import { supportEn } from './en/support'
import { errorsEn } from './en/errors'

type Prefixed<P extends string, T extends Record<string, string>> = {
  [K in keyof T & string as `${P}.${K}`]: string
}

function prefixObj<P extends string, T extends Record<string, string>>(
  prefix: P,
  obj: T,
): Prefixed<P, T> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(obj)) {
    out[`${prefix}.${k}`] = v
  }
  return out as Prefixed<P, T>
}

export const viDict = {
  ...prefixObj('common', commonVi),
  ...prefixObj('nav', navVi),
  ...prefixObj('explore', exploreVi),
  ...prefixObj('nft', nftVi),
  ...prefixObj('shop', shopVi),
  ...prefixObj('account', accountVi),
  ...prefixObj('auth', authVi),
  ...prefixObj('support', supportVi),
  ...prefixObj('errors', errorsVi),
} as const

export type I18nKey = keyof typeof viDict

export const enDict: Record<I18nKey, string> = {
  ...prefixObj('common', commonEn),
  ...prefixObj('nav', navEn),
  ...prefixObj('explore', exploreEn),
  ...prefixObj('nft', nftEn),
  ...prefixObj('shop', shopEn),
  ...prefixObj('account', accountEn),
  ...prefixObj('auth', authEn),
  ...prefixObj('support', supportEn),
  ...prefixObj('errors', errorsEn),
}
