import { defaultTreeAdapter as tree, type DefaultTreeAdapterTypes } from 'parse5';

export type Element = DefaultTreeAdapterTypes.Element;
export type ParentNode = DefaultTreeAdapterTypes.ParentNode;

export function* elements(parent: ParentNode): Generator<Element> {
  for (const child of parent.childNodes) {
    if (!tree.isElementNode(child)) continue;
    yield child;
    yield* elements(child);
  }
}

export function findElement(parent: ParentNode, matches: (element: Element) => boolean) {
  for (const element of elements(parent)) {
    if (matches(element)) return element;
  }
}

export function attribute(element: Element, name: string) {
  return element.attrs.find((attr) => attr.name === name)?.value;
}

export function hasClass(element: Element, name: string) {
  return attribute(element, 'class')?.split(/\s+/).includes(name);
}

export function textContent(parent: ParentNode): string {
  return parent.childNodes.map((child) => {
    if (tree.isTextNode(child)) return child.value;
    return tree.isElementNode(child) ? textContent(child) : '';
  }).join('').replace(/\s+/g, ' ');
}
