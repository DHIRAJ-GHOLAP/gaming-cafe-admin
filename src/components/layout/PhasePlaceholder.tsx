import Link from 'next/link';
import { Layers } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

interface PhasePlaceholderProps {
  title: string;
  phase: string;
  description: string;
  ownerOnly?: boolean;
}

export function PhasePlaceholder({
  title,
  phase,
  description,
  ownerOnly,
}: PhasePlaceholderProps) {
  return (
    <div className="max-w-2xl space-y-4">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50">{title}</h1>
        <Badge variant="sky">{phase}</Badge>
        {ownerOnly && <Badge variant="emerald">Owner Only</Badge>}
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm text-zinc-300">
            <Layers className="h-4 w-4 text-emerald-400" />
            Scheduled Module
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-zinc-400">
          <p>{description}</p>
          <Link href="/">
            <Button variant="outline" size="sm">
              Back to Live Floor
            </Button>
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
