import type { Metadata } from 'next'
import { LegalPage, type LegalSection } from '@/components/legal-page'
import { INDEXABLE_ROBOTS } from '@/lib/site'

export const metadata: Metadata = {
  title: 'Terms of Service',
  description: 'The rules for using Rebel Dramas, including accounts, rewards, ads, and content.',
  alternates: { canonical: '/terms' },
  robots: INDEXABLE_ROBOTS,
}

const SECTIONS: LegalSection[] = [
  {
    heading: '1. About these terms',
    paragraphs: [
      'These Terms of Service ("Terms") govern your use of the Rebel Dramas app, website, and related services (together, "Rebel Dramas"). By opening or using Rebel Dramas, you agree to these Terms. If you do not agree, please do not use the service.',
    ],
  },
  {
    heading: '2. Who can use Rebel Dramas',
    paragraphs: [
      'You must be at least 18 years old, or the age of majority where you live, to use Rebel Dramas. If you are below that age, you may only use the service with the involvement and consent of a parent or legal guardian. You may not use Rebel Dramas if doing so would break the laws that apply to you.',
    ],
  },
  {
    heading: '3. The service',
    paragraphs: [
      'Rebel Dramas offers short, vertical drama episodes that you can watch for free. Episodes are supported by advertising, and short ads may play between episodes. We also offer optional promotional features such as a VIP preview, coins, and points.',
      'Stories, episode clips, posters, and other content are provided for entertainment only. They are works of fiction, and any resemblance to real people or events is coincidental.',
    ],
  },
  {
    heading: '4. Your profile',
    paragraphs: [
      'Rebel Dramas creates a guest profile automatically so you can keep your watch progress, list, and preferences. Your profile is linked to a profile ID stored on your device. Keep that ID private, because anyone with it may be able to view or change the profile. You are responsible for activity that happens through your profile.',
    ],
  },
  {
    heading: '5. Acceptable use',
    paragraphs: ['When using Rebel Dramas, you agree that you will not:'],
    bullets: [
      'Copy, record, download, or redistribute episodes, posters, or any other content except as we expressly allow.',
      'Scrape, crawl, or use automated tools to collect content or data from the service.',
      'Reverse engineer, tamper with, or try to bypass security, advertising, or access controls.',
      'Interfere with the operation of the service or other people’s use of it.',
      'Use the service for anything unlawful, infringing, fraudulent, or harmful.',
    ],
  },
  {
    heading: '6. Content and intellectual property',
    paragraphs: [
      'Rebel Dramas and its licensors own the app, the website, the interface, the stories, the episode clips, the artwork, and the Rebel Dramas name and logos. Subject to these Terms, we give you a limited, personal, non-exclusive, non-transferable, non-commercial license to view the content inside the service. All other rights are reserved.',
    ],
  },
  {
    heading: '7. Advertising',
    paragraphs: [
      'Rebel Dramas is supported by ads supplied by third-party advertising partners. We do not control the content of those ads, and any interaction you have with an advertiser is between you and that advertiser. Ad availability may vary by region and device, and ads may not always be available.',
    ],
  },
  {
    heading: '8. Coins, points, and VIP preview',
    paragraphs: [
      'Coins, points, streaks, and VIP status are promotional features with no cash value. They cannot be exchanged for money, transferred, or sold. We may adjust, expire, or withdraw these features, and they may reset if app data is cleared or your profile becomes inactive.',
    ],
  },
  {
    heading: '9. Third-party services',
    paragraphs: [
      'Rebel Dramas may link to app stores, advertisers, or other third-party services. Those services are governed by their own terms and privacy policies, and we are not responsible for them.',
    ],
  },
  {
    heading: '10. Disclaimers',
    paragraphs: [
      'Rebel Dramas is provided "as is" and "as available". To the fullest extent permitted by law, we do not make warranties of any kind, whether express or implied, including that the service will be uninterrupted, error-free, or secure, or that content will always be available. We may add, change, or remove stories and features at any time.',
    ],
  },
  {
    heading: '11. Limitation of liability',
    paragraphs: [
      'To the fullest extent permitted by law, Rebel Dramas and its team will not be liable for indirect, incidental, special, consequential, or punitive damages, or for any loss of data, profits, or goodwill, arising from your use of or inability to use the service. This does not limit liability that cannot be limited by law.',
    ],
  },
  {
    heading: '12. Ending your access and changes to these Terms',
    paragraphs: [
      'You can stop using Rebel Dramas at any time. We may suspend or end access to the service, or to individual features, if we reasonably believe these Terms have been broken or if we discontinue the service.',
      'We may update these Terms from time to time. When we do, we will post the updated Terms on this page and update the "Last updated" date. Continuing to use Rebel Dramas after the changes take effect means you accept the updated Terms.',
    ],
  },
  {
    heading: '13. Contact',
    paragraphs: [
      'If you have questions about these Terms, reach us through Help & Feedback on your Profile page inside the app.',
    ],
  },
]

export default function TermsPage() {
  return (
    <LegalPage
      eyebrow="The rules of the reel"
      title="Terms of Service"
      updated="December 25, 2026"
      intro="These Terms explain how Rebel Dramas works and what you can expect from us, and what we expect from you."
      sections={SECTIONS}
    />
  )
}
