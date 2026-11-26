import React from 'react';
import { Composition } from 'remotion';
import { EnterpriseMain, E_TOTAL } from './enterprise/Main';
import { OwnerMain, O_TOTAL } from './owner/Main';

export const Root: React.FC = () => (
  <>
    <Composition id="Enterprise" component={EnterpriseMain} durationInFrames={E_TOTAL} fps={30} width={1920} height={1080} defaultProps={{ bgm: true }} />
    <Composition id="Owner" component={OwnerMain} durationInFrames={O_TOTAL} fps={30} width={1080} height={1920} defaultProps={{ bgm: true, voice: false }} />
  </>
);
