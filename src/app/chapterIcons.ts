import type { ComponentType } from 'react';
import {
  Binary,
  Cable,
  Compass,
  Cpu,
  FileCode2,
  FlaskConical,
  Layers,
  Link2,
  Ruler,
  ShieldCheck,
  Workflow,
  type LucideProps,
} from 'lucide-react';

export const chapterIcons: Record<string, ComponentType<LucideProps>> = {
  '00': Compass,
  '01': Binary,
  '02': Layers,
  '03': FileCode2,
  '04': Link2,
  '05': Ruler,
  '06': Cpu,
  '07': Cable,
  '08': Workflow,
  '09': ShieldCheck,
  '10': FlaskConical,
};
