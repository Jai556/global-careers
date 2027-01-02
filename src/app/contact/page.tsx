import type { Metadata } from 'next';
import Sky from '@/components/Sky/Sky';
import ContactSupportForm from '@/components/Contact/ContactSupportForm';

export const metadata: Metadata = {
  title: 'Contact',
  description: 'Report a bug, ask a question or suggest a feature for Global Careers.',
  alternates: { canonical: '/contact' }
};

export default function ContactPage() {
  return (
    <Sky title="Tell us what went wrong, or what is missing">
      <ContactSupportForm />
    </Sky>
  );
}
