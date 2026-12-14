import { useI18n } from '../i18n'
import SecurityPolicyVi from './legal/SecurityPolicyVi'
import SecurityPolicyEn from './legal/SecurityPolicyEn'

export default function SecurityPolicy() {
  const { lang } = useI18n()
  return lang === 'en' ? <SecurityPolicyEn /> : <SecurityPolicyVi />
}
