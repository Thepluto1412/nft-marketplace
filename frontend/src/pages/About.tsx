import { useI18n } from '../i18n'
import AboutVi from './legal/AboutVi'
import AboutEn from './legal/AboutEn'

export default function About() {
  const { lang } = useI18n()
  return lang === 'en' ? <AboutEn /> : <AboutVi />
}
