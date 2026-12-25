import type { Metadata } from 'next'
import { LegalPage, type LegalSection } from '@/components/legal-page'
import { INDEXABLE_ROBOTS } from '@/lib/site'

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'How Rebel Dramas collects, uses, and protects your information.',
  alternates: { canonical: '/privacy' },
  robots: INDEXABLE_ROBOTS,
}

const SECTIONS: LegalSection[] = [
  {
    heading: '1. Overview',
    paragraphs: [
      'This Privacy Policy explains what information Rebel Dramas collects when you use our app and website, how we use it, and the choices you have. We aim to collect only what we need to run the service and show ads that keep episodes free.',
    ],
  },
  {
    heading: '2. Information we collect',
    paragraphs: ['We collect the following categories of information:'],
    bullets: [
      'Profile information: a random profile ID stored on your device, the nickname you enter, your app preferences, and your watch progress, liked and saved stories.',
      'Usage information: which episodes you open, how far you watch, interactions with rewards features, and general device or browser details such as device type, operating system, language, and approximate region.',
      'Analytics information: aggregated page and feature usage collected through privacy-friendly analytics, such as Vercel Analytics.',
      'Advertising information: our advertising partners, such as HilltopAds and other ad networks, may collect device identifiers, IP address, approximate location, and ad interaction data to deliver, measure, and improve ads.',
      'Messages you send us: information you include when you contact us through Help & Feedback.',
    ],
  },
  {
    heading: '3. How we use information',
    paragraphs: ['We use information to:'],
    bullets: [
      'Run Rebel Dramas, remember where you left off, and keep your list and preferences in sync.',
      'Maintain rewards balances such as coins, points, and streaks, and manage VIP preview status.',
      'Show advertisements, including interstitials between episodes, and measure their performance.',
      'Understand how features are used so we can improve the app and its catalog.',
      'Protect the service against abuse, fraud, and security problems, and comply with legal obligations.',
    ],
  },
  {
    heading: '4. Legal bases',
    paragraphs: [
      'If you live in a region such as the European Economic Area or the United Kingdom, we rely on these legal bases: performing our contract with you (providing the app and your profile), our legitimate interests (operating, securing, and improving the service, and showing non-personalized ads where permitted), your consent where required (for example, personalized advertising or certain analytics), and legal obligations.',
    ],
  },
  {
    heading: '5. Sharing information',
    paragraphs: [
      'We do not sell your personal information. We share information only with service providers who help us run Rebel Dramas, such as hosting, database, analytics, and advertising partners, and only as needed for the purposes described above. Advertising partners may act as independent controllers for their own advertising activities.',
      'We may also disclose information if required by law, to protect rights and safety, or as part of a merger, acquisition, or sale of assets, where the new owner would continue to be bound by this policy.',
    ],
  },
  {
    heading: '6. Cookies and local storage',
    paragraphs: [
      'We store your profile ID and preferences on your device or browser so Rebel Dramas can recognize your session and keep your progress. We do not use our own third-party tracking cookies. Advertising partners may use identifiers and similar technologies to show and measure ads, subject to their own policies and your choices.',
    ],
  },
  {
    heading: '7. Data retention',
    paragraphs: [
      'We keep your profile, watch history, and preferences for as long as your profile is in use, and then for a reasonable period to resolve disputes and meet legal requirements. Aggregated analytics and ad performance data are kept only as long as needed for the purposes described in this policy.',
    ],
  },
  {
    heading: '8. Your choices and rights',
    paragraphs: ['Depending on where you live, you may have the right to:'],
    bullets: [
      'Access a copy of the information we hold about your profile.',
      'Correct inaccurate information, such as updating your nickname in the app.',
      'Delete your profile and its data, for example by clearing the app or site data on your device or contacting us through Help & Feedback.',
      'Object to or restrict certain processing, or withdraw consent where we rely on it.',
      'Opt out of personalized advertising through your device settings, such as your advertising ID settings, or the ad partner’s ad settings page.',
      'Lodge a complaint with your local data protection authority.',
    ],
  },
  {
    heading: '9. Security',
    paragraphs: [
      'We use reasonable technical and organizational measures to protect your information. No method of transmission or storage is completely secure, and your profile ID acts like a key to your profile, so please keep it private.',
    ],
  },
  {
    heading: '10. Children’s privacy',
    paragraphs: [
      'Rebel Dramas is not directed to children under 13 (or under 16 in the European Economic Area). We do not knowingly collect personal information from children. If you believe a child has used the service, contact us through Help & Feedback and we will delete the related data.',
    ],
  },
  {
    heading: '11. International transfers',
    paragraphs: [
      'Our service providers may process information in the United States and other countries where they operate. Where required, we use safeguards such as standard contractual clauses for these transfers.',
    ],
  },
  {
    heading: '12. Changes to this policy',
    paragraphs: [
      'We may update this Privacy Policy from time to time. When we do, we will post the updated version on this page and update the "Last updated" date. If the changes are significant, we will make that clear in the app.',
    ],
  },
  {
    heading: '13. Contact',
    paragraphs: [
      'If you have questions or requests about privacy or your information, reach us through Help & Feedback on your Profile page inside the app.',
    ],
  },
]

export default function PrivacyPage() {
  return (
    <LegalPage
      eyebrow="How we handle your data"
      title="Privacy Policy"
      updated="December 25, 2026"
      intro="Here is what Rebel Dramas collects, why we collect it, and the control you have over your information."
      sections={SECTIONS}
    />
  )
}
