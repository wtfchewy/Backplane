/** Draws the start page: what the window shows while it has no hub's page. */
import { ipcRenderer } from "electron";

import { START_ACTION, START_STATE } from "./channels.ts";

export interface StartAction {
  readonly id: string;
  readonly label: string;
}

export interface StartState {
  readonly title: string;
  readonly detail?: string;
  /** The hub's own words, as it wrote them. */
  readonly log?: string;
  readonly input?: {
    readonly label: string;
    readonly placeholder: string;
    readonly submit: StartAction;
    readonly value?: string;
    readonly error?: string;
  };
  /** The first is the main one, unless there is an input. */
  readonly actions: ReadonlyArray<StartAction>;
}

const MARK =
  "M130.50000,32.69817L91.68666,44.82734L91.50000,44.67666L91.50000,44.88567L52.85411,56.96251L52.50000,56.67666L52.50000,57.07317L28.50000,64.57317L28.50000,169.23933L66.84865,157.25538L73.39830,162.54245L21.50000,178.76067L21.50000,59.42683L156.50000,17.23933L156.50000,53.66461L149.50000,48.01401L149.50000,26.76067L130.51921,32.69217L130.50000,32.67666ZM213.50000,179.67666L207.70652,175.00000L209.00000,175.00000L209.00000,109.00000L205.00000,109.00000L205.00000,172.81522L181.50000,153.84534L181.50000,117.32727L137.50000,81.80919L137.50000,47.32334L213.50000,108.67273ZM98.50000,59.32334L174.50000,120.67273L174.50000,191.67666L168.70652,187.00000L170.00000,187.00000L170.00000,121.00000L166.00000,121.00000L166.00000,184.81522L142.50000,165.84534L142.50000,129.32727L98.50000,93.80919ZM59.50000,71.32334L135.50000,132.67273L135.50000,203.67666L129.70652,199.00000L131.00000,199.00000L131.00000,133.00000L127.00000,133.00000L127.00000,196.81522L59.50000,142.32727Z";

function element<K extends keyof HTMLElementTagNameMap>(
  name: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: Node[]
): HTMLElementTagNameMap[K] {
  const made = Object.assign(document.createElement(name), props);
  made.append(...children);
  return made;
}

function mark(): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 256 256");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("fill", "currentColor");
  path.setAttribute("fill-rule", "evenodd");
  path.setAttribute("transform", "translate(10.500 17.540) scale(1.0000)");
  path.setAttribute("d", MARK);
  svg.append(path);
  return svg;
}

const act = (id: string, text?: string) => void ipcRenderer.invoke(START_ACTION, id, text);

function draw(state: StartState): void {
  const main = element("main", {}, mark(), element("h1", { textContent: state.title }));
  if (state.detail) main.append(element("p", { textContent: state.detail }));
  if (state.log) main.append(element("pre", { textContent: state.log }));
  const { input } = state;
  if (input) {
    const field = element("input", {
      type: "text",
      ariaLabel: input.label,
      placeholder: input.placeholder,
      value: input.value ?? "",
      spellcheck: false,
      autofocus: true,
    });
    const form = element(
      "form",
      {
        onsubmit: (event) => {
          event.preventDefault();
          act(input.submit.id, field.value);
        },
      },
      field,
      element("button", { className: "primary", textContent: input.submit.label }),
    );
    if (input.error) {
      const error = element("p", { className: "error", textContent: input.error });
      error.setAttribute("role", "alert");
      form.append(error);
    }
    main.append(form);
  }
  if (state.actions.length > 0) {
    main.append(
      element(
        "div",
        { className: "actions" },
        ...state.actions.map(({ id, label }, index) =>
          element("button", {
            type: "button",
            className: index === 0 && !input ? "primary" : "",
            textContent: label,
            onclick: () => act(id),
          }),
        ),
      ),
    );
  }
  document.body.replaceChildren(main);
  main.querySelector<HTMLElement>("input, button")?.focus();
}

export function startPage(): void {
  ipcRenderer.on(START_STATE, (_event, state: StartState) => draw(state));
  window.addEventListener("DOMContentLoaded", () => {
    void ipcRenderer.invoke(START_STATE).then((state: StartState | null) => {
      if (state) draw(state);
    });
  });
}
