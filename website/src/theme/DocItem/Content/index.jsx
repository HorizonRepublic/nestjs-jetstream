import React from 'react';
import Content from '@theme-original/DocItem/Content';
import PageActions from '@site/src/components/PageActions';

export default function ContentWrapper(props) {
  return (
    <>
      <PageActions />
      <Content {...props} />
    </>
  );
}
