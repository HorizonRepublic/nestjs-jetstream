import React from 'react';
import MDXComponents from '@theme-original/MDXComponents';
import Contributors from '@site/src/components/Contributors';
import * as Diagrams from '@site/src/components/Diagrams';
import Example from '@site/src/components/Example';
import Since from '@site/src/components/Since';

function ScrollableTable(props) {
  return (
    <div className="markdown-table-wrapper">
      <table {...props} />
    </div>
  );
}

export default {
  ...MDXComponents,
  table: ScrollableTable,
  Contributors,
  ...Diagrams,
  Example,
  Since,
};
