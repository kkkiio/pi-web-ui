import type { DilComponents } from "@kkkiio/dil-react";
import { mermaid } from "@streamdown/mermaid";
import { useEffect, useId, useState } from "react";
import type { BundledLanguage } from "shiki";
import { CodeBlock, CodeBlockCopyButton, CodeBlockHeader } from "@/components/ai-elements/code-block";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { LensInlineCode, LensMarkdownLink, LensText } from "./lens-inline";

/** Pi controls and code previews for assistant replies. */
export const piComponents: DilComponents = {
  Button,
  Spinner,
  Textarea,
  CodeBlock: CopyableCode,
  Mermaid: MermaidDiagram,
};

/** Enable local file previews for completed replies in Git sessions. */
export const lensComponents: DilComponents = {
  ...piComponents,
  TextNode: LensText,
  InlineCode: LensInlineCode,
  Link: LensMarkdownLink,
};

function CopyableCode({ code, language }: { readonly code: string; readonly language?: string }) {
  return (
    <CodeBlock className="my-2" code={code} language={(language ?? "text") as BundledLanguage}>
      <CodeBlockHeader className="justify-end py-0.5">
        <CodeBlockCopyButton aria-label="Copy code" />
      </CodeBlockHeader>
    </CodeBlock>
  );
}

function MermaidDiagram({ code }: { readonly code: string }) {
  const id = `dil-mermaid-${useId().replace(/[^\w-]/g, "")}`;
  const [rendered, setRendered] = useState<{ code: string; svg: string }>();

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { svg } = await mermaid
          .getMermaid({ securityLevel: "strict", suppressErrorRendering: true })
          .render(id, code);
        if (active) setRendered({ code, svg });
      } catch {
        if (active) setRendered(undefined);
      }
    })();
    return () => {
      active = false;
    };
  }, [code, id]);

  if (rendered?.code !== code) return <CopyableCode code={code} />;
  return (
    <div
      aria-label="Mermaid diagram"
      className="my-2 overflow-x-auto [&>svg]:h-auto [&>svg]:max-w-full"
      role="img"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: Mermaid sanitizes its generated SVG in strict mode.
      dangerouslySetInnerHTML={{ __html: rendered.svg }}
    />
  );
}
