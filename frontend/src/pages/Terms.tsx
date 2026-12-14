import { useI18n } from '../i18n'
import TermsVi from './legal/TermsVi'
import TermsEn from './legal/TermsEn'

export default function Terms() {
  const { lang } = useI18n()
  return lang === 'en' ? <TermsEn /> : <TermsVi />
}
