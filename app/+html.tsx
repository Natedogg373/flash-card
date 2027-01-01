import { ScrollViewStyleReset } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

const LAYOUT_CSS = [
  'html,body,#root{max-width:100%;overflow-x:hidden;min-width:0}',
  'body{padding-top:env(safe-area-inset-top,0px);padding-right:env(safe-area-inset-right,0px);padding-bottom:env(safe-area-inset-bottom,0px);padding-left:env(safe-area-inset-left,0px)}',
  'a,button,[role="button"],[role="link"],[role="tab"]{min-height:44px;box-sizing:border-box}',
].join('');

export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover"
        />
        <ScrollViewStyleReset />
        <style id="flash-layout" dangerouslySetInnerHTML={{ __html: LAYOUT_CSS }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
