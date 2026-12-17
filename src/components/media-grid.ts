import {
  html,
  LitElement,
  unsafeCSS,
  type CSSResultGroup,
  type PropertyValues,
  type TemplateResult,
} from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { createRef, ref, type Ref } from 'lit/directives/ref.js';

import { MediaGridController } from '../components-lib/media-grid-controller.js';
import type { ViewDisplayConfig } from '../config/schema/common/display.js';
import mediaGridStyle from '../scss/media-grid.scss?inline';
import { fireAdvancedCameraCardEvent } from '../utils/fire-advanced-camera-card-event.js';

export interface MediaGridFullscreenEvent {
  fullscreen: boolean;
}

@customElement('advanced-camera-card-media-grid')
export class AdvancedCameraCardMediaGrid extends LitElement {
  @property({ attribute: false })
  public selected?: string;

  @property({ attribute: false })
  public displayConfig?: ViewDisplayConfig;

  @property({ attribute: false })
  public fullscreen?: boolean;

  private _controller: MediaGridController | null = null;
  private _refSlot: Ref<HTMLSlotElement> = createRef();

  private _fullscreenHandler = (): void => {
    this._updateFullscreenState();
  };

  private _isInFullscreen(): boolean {
    const fsElement =
      document.fullscreenElement ??
      (
        document as Document & {
          webkitFullscreenElement?: Element;
          webkitCurrentFullScreenElement?: Element;
        }
      ).webkitFullscreenElement ??
      (
        document as Document & {
          webkitFullscreenElement?: Element;
          webkitCurrentFullScreenElement?: Element;
        }
      ).webkitCurrentFullScreenElement;

    if (!fsElement) {
      return false;
    }

    if (fsElement === this) {
      return true;
    }

    let current: Node | null = this.parentNode;
    while (current) {
      if (current === fsElement) {
        return true;
      }
      current = current instanceof ShadowRoot ? current.host : current.parentNode;
    }
    return false;
  }

  private _updateFullscreenState(): void {
    const isFullscreen = this.fullscreen ?? this._isInFullscreen();
    const fullscreenSelected = isFullscreen && !!this.selected;
    const changed = this.hasAttribute('fullscreen-selected') !== fullscreenSelected;

    this.toggleAttribute('fullscreen-selected', fullscreenSelected);
    if (fullscreenSelected) {
      this.scrollTop = 0;
    }
    this._controller?.setFullscreenSelected(fullscreenSelected);

    if (changed) {
      fireAdvancedCameraCardEvent<MediaGridFullscreenEvent>(
        this,
        'media-grid:fullscreen',
        { fullscreen: fullscreenSelected },
      );
    }
  }

  connectedCallback(): void {
    super.connectedCallback();

    document.addEventListener('fullscreenchange', this._fullscreenHandler);
    document.addEventListener('webkitfullscreenchange', this._fullscreenHandler);
    this._updateFullscreenState();

    // Ensure the controller is recreated.
    this.requestUpdate();
  }

  disconnectedCallback(): void {
    document.removeEventListener('fullscreenchange', this._fullscreenHandler);
    document.removeEventListener('webkitfullscreenchange', this._fullscreenHandler);

    this._controller?.destroy();
    this._controller = null;
    super.disconnectedCallback();
  }

  protected updated(changedProps: PropertyValues): void {
    if (!this._controller && this._refSlot.value) {
      this._controller = new MediaGridController(this._refSlot.value, {
        selected: this.selected,
        displayConfig: this.displayConfig,
      });
    }

    if (changedProps.has('selected')) {
      if (this.selected) {
        this._controller?.selectCell(this.selected);
      } else {
        this._controller?.unselectAll();
      }
    }

    if (changedProps.has('displayConfig')) {
      this._controller?.setDisplayConfig(this.displayConfig ?? null);
    }

    this._updateFullscreenState();
  }

  protected render(): TemplateResult | void {
    return html`<slot ${ref(this._refSlot)}></slot> `;
  }

  static get styles(): CSSResultGroup {
    return unsafeCSS(mediaGridStyle);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'advanced-camera-card-media-grid': AdvancedCameraCardMediaGrid;
  }
}
