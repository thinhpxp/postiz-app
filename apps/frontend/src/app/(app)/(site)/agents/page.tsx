import { Metadata } from 'next';
import { redirect } from 'next/navigation';

export const metadata: Metadata = {
  title: 'Postiz - Agent',
  description: '',
};

export default async function Page(props: {
  searchParams?: Promise<{ tab?: string }>;
}) {
  const sp = props.searchParams ? await props.searchParams : {};
  if (sp?.tab === 'routines') {
    return redirect('/agents/new?tab=routines');
  }
  return redirect('/agents/new');
}
