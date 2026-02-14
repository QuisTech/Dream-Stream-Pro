
export type CameraPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
export type CameraShape = 'circle' | 'rect';

export interface Recording {
  id: string;
  blob: Blob;
  url: string;
  timestamp: number;
  duration: number;
  name: string;
}

export interface AIAnalysis {
  title: string;
  summary: string;
  tags: string[];
}
