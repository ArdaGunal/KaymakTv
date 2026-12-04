import React from 'react';
import type { useActivityActions } from '../hooks/useActivityActions';
import NoteEditorModal from './NoteEditorModal';
import ReportContentModal from './ReportContentModal';

type Props = Pick<ReturnType<typeof useActivityActions>, 'noteEditor' | 'reportEditor'>;

export default function ActivityActionModals({ noteEditor, reportEditor }: Props) {
  return (
    <>
      {noteEditor?.visible && <NoteEditorModal {...noteEditor} />}
      {reportEditor?.visible && <ReportContentModal {...reportEditor} />}
    </>
  );
}
