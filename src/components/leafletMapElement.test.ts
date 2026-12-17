import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	createLeafletMapClass,
	type LeafletMapHostElement,
	type LeafletModule
} from '@/components/leafletMapElement';

class FakeHTMLElement implements LeafletMapHostElement {
	dataset: DOMStringMap = {
		latitude: '42.97275',
		longitude: '-2.520117',
		zoom: '15',
		markerComponent: '<a href="https://example.com">Leixegarate Aterpea</a>'
	};
	isConnected = true;
}

interface MockObserverRecord {
	callback: IntersectionObserverCallback;
	options?: IntersectionObserverInit;
	observe: ReturnType<typeof vi.fn<(target: Element) => void>>;
	disconnect: ReturnType<typeof vi.fn<() => void>>;
	trigger: (isIntersecting: boolean) => void;
}

function createMockLeaflet() {
	const scrollWheelZoomEnable = vi.fn();
	const draggingEnable = vi.fn();
	const remove = vi.fn();
	const once = vi.fn();
	const setView = vi.fn();
	const mapInstance = {
		setView,
		once,
		remove,
		scrollWheelZoom: { enable: scrollWheelZoomEnable },
		dragging: { enable: draggingEnable }
	};
	setView.mockReturnValue(mapInstance);

	const tileLayerAddTo = vi.fn();
	const tileLayer = vi.fn(() => ({ addTo: tileLayerAddTo }));

	const iconInstance = { iconUrl: '/assets/icons/marker.svg' };
	const icon = vi.fn(() => iconInstance);

	const bindPopup = vi.fn();
	const markerAddTo = vi.fn(() => ({ bindPopup }));
	const marker = vi.fn(() => ({ addTo: markerAddTo }));

	const map = vi.fn(() => mapInstance);

	const leaflet = {
		map,
		tileLayer,
		icon,
		marker
	} as unknown as LeafletModule;

	return {
		leaflet,
		map,
		mapInstance,
		setView,
		once,
		remove,
		scrollWheelZoomEnable,
		draggingEnable,
		tileLayer,
		tileLayerAddTo,
		icon,
		iconInstance,
		marker,
		markerAddTo,
		bindPopup
	};
}

function flushMicrotasks() {
	return new Promise<void>(resolve => {
		setTimeout(resolve, 0);
	});
}

describe('LeafletMap', () => {
	const originalIntersectionObserver = globalThis.IntersectionObserver;
	let observers: MockObserverRecord[];

	beforeEach(() => {
		observers = [];

		class MockIntersectionObserver {
			readonly root = null;
			readonly rootMargin: string;
			readonly thresholds = [0];
			private readonly record: MockObserverRecord;

			constructor(
				callback: IntersectionObserverCallback,
				options?: IntersectionObserverInit
			) {
				this.rootMargin = options?.rootMargin ?? '0px';
				const observe = vi.fn();
				const disconnect = vi.fn();
				this.record = {
					callback,
					options,
					observe,
					disconnect,
					trigger: (isIntersecting: boolean) => {
						callback(
							[{ isIntersecting } as IntersectionObserverEntry],
							this as unknown as IntersectionObserver
						);
					}
				};
				observers.push(this.record);
			}

			observe(target: Element) {
				this.record.observe(target);
			}

			unobserve() {}

			disconnect() {
				this.record.disconnect();
			}

			takeRecords() {
				return [];
			}
		}

		globalThis.IntersectionObserver =
			MockIntersectionObserver as unknown as typeof IntersectionObserver;
	});

	afterEach(() => {
		globalThis.IntersectionObserver = originalIntersectionObserver;
		vi.restoreAllMocks();
	});

	it('defers loading Leaflet until the element intersects the viewport', async () => {
		const mocks = createMockLeaflet();
		const loadAssets = vi.fn(async () => mocks.leaflet);
		const LeafletMap = createLeafletMapClass(FakeHTMLElement, loadAssets);
		const element = new LeafletMap();

		element.connectedCallback();

		expect(observers).toHaveLength(1);
		expect(observers[0].options).toEqual({ rootMargin: '200px' });
		expect(observers[0].observe).toHaveBeenCalledWith(element);
		expect(loadAssets).not.toHaveBeenCalled();
		expect(mocks.map).not.toHaveBeenCalled();

		// Non-intersecting callback should not trigger loading
		observers[0].trigger(false);
		await flushMicrotasks();
		expect(loadAssets).not.toHaveBeenCalled();
		expect(observers[0].disconnect).not.toHaveBeenCalled();

		// Intersecting callback disconnects observer and initializes map
		observers[0].trigger(true);
		await flushMicrotasks();

		expect(observers[0].disconnect).toHaveBeenCalledTimes(1);
		expect(loadAssets).toHaveBeenCalledTimes(1);
		expect(mocks.map).toHaveBeenCalledWith(element, {
			scrollWheelZoom: false,
			dragging: false,
			attributionControl: false
		});
		expect(mocks.setView).toHaveBeenCalledWith([42.97275, -2.520117], 15);
		expect(mocks.tileLayer).toHaveBeenCalledWith(
			'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
			expect.objectContaining({ maxZoom: 19 })
		);
		expect(mocks.tileLayerAddTo).toHaveBeenCalledWith(mocks.mapInstance);
		expect(mocks.marker).toHaveBeenCalledWith([42.97275, -2.520117], {
			icon: mocks.iconInstance
		});
		expect(mocks.bindPopup).toHaveBeenCalledWith(
			'<a href="https://example.com">Leixegarate Aterpea</a>'
		);

		// Click-to-interact enables scrollWheelZoom and dragging
		const clickHandler = mocks.once.mock.calls[0]?.[1] as () => void;
		expect(mocks.once).toHaveBeenCalledWith('click', expect.any(Function));
		clickHandler();
		expect(mocks.scrollWheelZoomEnable).toHaveBeenCalledTimes(1);
		expect(mocks.draggingEnable).toHaveBeenCalledTimes(1);
	});

	it('disconnects the observer on disconnect before intersection', () => {
		const mocks = createMockLeaflet();
		const loadAssets = vi.fn(async () => mocks.leaflet);
		const LeafletMap = createLeafletMapClass(FakeHTMLElement, loadAssets);
		const element = new LeafletMap();

		element.connectedCallback();
		element.isConnected = false;
		element.disconnectedCallback();

		expect(observers[0].disconnect).toHaveBeenCalledTimes(1);
		expect(loadAssets).not.toHaveBeenCalled();
		expect(mocks.map).not.toHaveBeenCalled();
	});

	it('removes the Leaflet map instance on disconnect after initialization', async () => {
		const mocks = createMockLeaflet();
		const loadAssets = vi.fn(async () => mocks.leaflet);
		const LeafletMap = createLeafletMapClass(FakeHTMLElement, loadAssets);
		const element = new LeafletMap();

		element.connectedCallback();
		observers[0].trigger(true);
		await flushMicrotasks();

		expect(mocks.map).toHaveBeenCalledTimes(1);

		element.isConnected = false;
		element.disconnectedCallback();

		expect(mocks.remove).toHaveBeenCalledTimes(1);
	});

	it('skips map creation if disconnected while Leaflet is still loading', async () => {
		const mocks = createMockLeaflet();
		let resolveImport!: (value: LeafletModule) => void;
		const loadAssets = vi.fn(
			() =>
				new Promise<LeafletModule>(resolve => {
					resolveImport = resolve;
				})
		);
		const LeafletMap = createLeafletMapClass(FakeHTMLElement, loadAssets);
		const element = new LeafletMap();

		element.connectedCallback();
		observers[0].trigger(true);
		expect(loadAssets).toHaveBeenCalledTimes(1);

		// Simulate ClientRouter navigation away before dynamic import resolves
		element.isConnected = false;
		element.disconnectedCallback();

		resolveImport(mocks.leaflet);
		await flushMicrotasks();

		expect(mocks.map).not.toHaveBeenCalled();
	});

	it('loads immediately when IntersectionObserver is unavailable', async () => {
		globalThis.IntersectionObserver =
			undefined as unknown as typeof IntersectionObserver;

		const mocks = createMockLeaflet();
		const loadAssets = vi.fn(async () => mocks.leaflet);
		const LeafletMap = createLeafletMapClass(FakeHTMLElement, loadAssets);
		const element = new LeafletMap();

		element.connectedCallback();
		await flushMicrotasks();

		expect(loadAssets).toHaveBeenCalledTimes(1);
		expect(mocks.map).toHaveBeenCalledTimes(1);
	});
});
