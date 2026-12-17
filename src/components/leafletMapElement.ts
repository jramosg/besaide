import type { LatLngTuple, Map as LeafletMapInstance } from 'leaflet';

export type LeafletModule = typeof import('leaflet');

export type LeafletLoader = () => Promise<LeafletModule>;

export async function loadLeafletAssets(): Promise<LeafletModule> {
	const [leafletModule, leafletCssModule] = await Promise.all([
		import('leaflet'),
		import('leaflet/dist/leaflet.css?inline')
	]);

	if (
		typeof document !== 'undefined' &&
		!document.head.querySelector('style[data-leaflet-css]')
	) {
		const style = document.createElement('style');
		style.setAttribute('data-leaflet-css', '');
		style.textContent = leafletCssModule.default;
		document.head.appendChild(style);
	}

	return (
		(leafletModule as LeafletModule & { default?: LeafletModule }).default ??
		leafletModule
	);
}

export interface LeafletMapHostElement {
	dataset: DOMStringMap;
	isConnected: boolean;
}

export function createLeafletMapClass<
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	TBase extends new (...args: any[]) => LeafletMapHostElement
>(Base: TBase, loadAssets: LeafletLoader = loadLeafletAssets) {
	return class LeafletMap extends Base {
		private observer?: IntersectionObserver;
		private map?: LeafletMapInstance;
		private loadId = 0;

		connectedCallback() {
			this.cleanup();
			const currentLoadId = ++this.loadId;

			if (typeof IntersectionObserver === 'undefined') {
				void this.loadAndInitMap(currentLoadId);
				return;
			}

			this.observer = new IntersectionObserver(
				entries => {
					if (!entries.some(entry => entry.isIntersecting)) {
						return;
					}

					this.observer?.disconnect();
					this.observer = undefined;
					void this.loadAndInitMap(currentLoadId);
				},
				{ rootMargin: '200px' }
			);

			this.observer.observe(this as unknown as Element);
		}

		disconnectedCallback() {
			this.loadId++;
			this.cleanup();
		}

		private cleanup() {
			this.observer?.disconnect();
			this.observer = undefined;

			if (this.map) {
				this.map.remove();
				this.map = undefined;
			}
		}

		private async loadAndInitMap(expectedLoadId: number) {
			let L: LeafletModule;
			try {
				L = await loadAssets();
			} catch (error) {
				if (this.isConnected && expectedLoadId === this.loadId) {
					console.error('Failed to load Leaflet map:', error);
				}
				return;
			}

			if (!this.isConnected || expectedLoadId !== this.loadId || this.map) {
				return;
			}

			const { latitude, longitude, zoom, markerComponent } = this.dataset;
			const latlng: LatLngTuple = [Number(latitude), Number(longitude)];

			const map = L.map(this as unknown as HTMLElement, {
				scrollWheelZoom: false,
				dragging: false,
				attributionControl: false
			}).setView(latlng, Number(zoom));

			this.map = map;

			// Habilitar interactividad al hacer clic
			map.once('click', () => {
				map.scrollWheelZoom.enable();
				map.dragging.enable();
			});

			L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
				maxZoom: 19,
				attribution:
					'&copy; <a href="http://www.openstreetmap.org/copyright">OpenStreetMap</a>'
			}).addTo(map);

			// Definir icono personalizado
			const myIcon = L.icon({
				iconUrl: '/assets/icons/marker.svg',
				iconSize: [52, 52],
				iconAnchor: [26, 52],
				popupAnchor: [1, -34],
				shadowSize: [41, 41]
			});

			if (markerComponent) {
				L.marker(latlng, { icon: myIcon })
					.addTo(map)
					.bindPopup(markerComponent);
			}
		}
	};
}
