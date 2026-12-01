import React from 'react';
import AnnouncementBar from '@theme-original/AnnouncementBar';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import useIsBrowser from '@docusaurus/useIsBrowser';

export default function AnnouncementBarWrapper(props) {
  const { siteConfig } = useDocusaurusContext();
  const isBrowser = useIsBrowser();

  if (isBrowser && Date.now() > siteConfig.customFields.announcementExpires) return null;

  return <AnnouncementBar {...props} />;
}
