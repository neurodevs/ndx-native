import { test, assert } from '@neurodevs/node-tdd'

import LibndxAdapter, {
    CharacteristicCallback,
    LibndxBindings,
    NativeCharCallback,
    RegisteredCallbackPointer,
} from '../../impl/LibndxAdapter.js'
import type {
    NativeAdvertisement,
    NativePeripheral,
    StartBleGattOptions,
} from '../../impl/LibndxAdapter.js'
import AbstractPackageTest from '../AbstractPackageTest.js'
import FakeLibndx from '../../testDoubles/Libndx/FakeLibndx.js'
import SpyLibndx from '../../testDoubles/Libndx/SpyLibndx.js'

export default class LibndxAdapterTest extends AbstractPackageTest {
    private static instance: SpyLibndx
    private static libndxPath = '/opt/local/lib/libndx.dylib'
    private static shouldThrowWhenLoadingBindings: boolean
    private static fakeBindings: LibndxBindings

    private static koffiLoadPath?: string
    private static koffiFuncSignatures?: string[]
    private static koffiProtoCalls?: string[]
    private static koffiStructCalls?: { name: string; fields: object }[]
    private static koffiDecodeCalls?: unknown[][]
    private static koffiCalls?: KoffiCall[]
    private static fakeDecodedData?: number[]

    private static readonly bleDeviceUuid = this.generateId()
    private static readonly bleCharacteristicUuid = this.generateId()
    private static readonly bleValueToWrite = this.generateId()
    private static readonly bleGattRssiIntervalMs = Math.random()

    private static readonly usbSerialNumber = this.generateId()
    private static readonly usbValueToWrite = this.generateId()

    private static readonly rfcommAddress = this.generateId()
    private static readonly rfcommNamePrefix = this.generateId()
    private static readonly rfcommDataToWrite = Buffer.from([
        0x02, 0x23, 0x00, 0x00, 0x03,
    ])

    private static readonly charCallbacks = [
        {
            charUuid: this.generateId(),
            charName: this.generateId(),
            onData: (
                _data: Buffer,
                _length: number,
                _timestampSec: number
            ) => {},
        },
    ]

    private static receivedAdvertisement: NativeAdvertisement

    private static readonly onAdvertisement = (
        advertisement: NativeAdvertisement
    ) => {
        this.receivedAdvertisement = advertisement
    }

    private static readonly fakeAdvertisement: NativeAdvertisement = {
        localName: 'TestSensor_0A1B',
        companyId: 0xffff,
        manufacturerData: 'ffff001122334455',
        serviceUuids: ['0000180a-0000-1000-8000-00805f9b34fb'],
        serviceData: { '0000180a-0000-1000-8000-00805f9b34fb': '0100' },
        rssi: -55,
        txPowerLevel: 4,
        isConnectable: true,
        timestampSec: 123.456,
    }

    private static receivedUsbData: Buffer
    private static receivedUsbLength: number
    private static receivedTimestampSec: number

    private static readonly usbOnDataCallback = (
        data: Buffer,
        length: number,
        timestampSec: number
    ) => {
        this.receivedUsbData = data
        this.receivedUsbLength = length
        this.receivedTimestampSec = timestampSec
    }

    private static readonly successfulResult = { status: 200 }

    private static readonly bleNamePrefix = this.generateId()

    private static readonly callsToDiscoverBle: {
        namePrefix: string
        onDiscovered: unknown
    }[] = []
    private static readonly callsToStartBleScan: {
        namePrefix: string
        onScanned: unknown
    }[] = []
    private static readonly callsToStopBleScan: string[][] = []
    private static readonly callsToCreateBleGatt: string[][] = []
    private static readonly callsToStartBleGatt: {
        uuid: string
        onConnected: unknown
        onLost: unknown
        onReconnect: unknown
        onDisconnected: unknown
        charCallbacks: CharacteristicCallback[]
    }[] = []
    private static readonly callsToRegisterBleGattCharCallbacks: {
        uuid: string
        charCallbacks: unknown
        numCallbacks: number
    }[] = []
    private static readonly callsToWriteBleGatt: string[][] = []
    private static readonly callsToStartBleGattRssiPolling: {
        uuid: string
        intervalMs: number
        onRssi: unknown
    }[] = []
    private static readonly callsToStopBleGattRssiPolling: string[][] = []
    private static readonly callsToStopBleGatt: string[][] = []

    private static readonly callsToCreateBleObserver: string[][] = []
    private static readonly callsToStartBleObserver: [
        string,
        RegisteredCallbackPointer,
    ][] = []
    private static readonly callsToStopBleObserver: string[][] = []

    private static fakeDiscoverUsbResult: Record<string, unknown> = {
        status: 200,
        serial_numbers: [],
    }

    private static readonly callsToCreateUsb: string[][] = []
    private static readonly callsToStartUsb: [
        string,
        RegisteredCallbackPointer,
    ][] = []
    private static readonly callsToWriteUsb: string[][] = []
    private static readonly callsToStopUsb: string[][] = []

    private static fakeDiscoverRfcommResult: Record<string, unknown> = {
        status: 200,
        addresses: [],
    }

    private static readonly callsToDiscoverRfcomm: string[][] = []
    private static readonly callsToCreateRfcomm: string[][] = []
    private static readonly callsToStartRfcomm: [
        string,
        RegisteredCallbackPointer,
    ][] = []
    private static readonly callsToWriteBleGattBytes: [
        string,
        string,
        Buffer,
        number,
    ][] = []
    private static readonly callsToWriteRfcomm: [string, Buffer, number][] = []
    private static readonly callsToStopRfcomm: string[][] = []
    private static numCallsToPumpRfcommEvents = 0
    private static fakeStartRfcommResult: Record<string, unknown> = {
        status: 200,
    }

    private static readonly callsToSetInterval: {
        callback: () => void
        ms?: number
    }[] = []
    private static readonly callsToClearInterval: unknown[] = []
    private static readonly fakeInterval = {}

    protected static async beforeEach() {
        await super.beforeEach()

        this.shouldThrowWhenLoadingBindings = false
        this.fakeBindings = this.FakeBindings()
        this.resetCallsToFakeBindings()
        this.clearAndFakeFfi()
        this.setFakeIntervals()

        LibndxAdapter.Class = SpyLibndx

        this.resetInstance()
        this.instance = this.LibndxAdapter()
    }

    @test()
    protected static async createsInstance() {
        assert.isTruthy(this.instance, 'Failed to create instance!')
    }

    @test()
    protected static async throwsWhenBindingsFailToLoad() {
        this.resetInstance()
        this.shouldThrowWhenLoadingBindings = true

        const err = assert.doesThrow(() => this.LibndxAdapter())
        const actual = (err.message ?? err.stack).replace(/\s+/g, '')

        assert.isEqual(
            actual,
            this.failedToLoadError,
            'Did not receive the expected error!'
        )
    }

    @test()
    protected static async callsKoffiLoadWithLibndxPath() {
        assert.isEqual(
            this.koffiLoadPath,
            this.libndxPath,
            'Did not call koffiLoad with the expected library path!'
        )
    }

    @test()
    protected static async registersExpectedKoffiFuncSignatures() {
        assert.isEqualDeep(
            this.koffiFuncSignatures,
            [
                'str discover_ble_uuid(str name_prefix, OnDiscoveredFn *on_discovered)',
                'str start_ble_scan(str name_prefix, OnScannedFn *on_scanned)',
                'str stop_ble_scan(str name_prefix)',
                'str create_ble_gatt_backend(str config)',
                'str start_ble_gatt_backend(str uuid, OnConnectedFn *on_connected, OnLostFn *on_lost, OnReconnectFn *on_reconnect, OnDisconnectedFn *on_disconnected, CharCallback *callbacks, int num_callbacks)',
                'str register_ble_gatt_char_callbacks(str uuid, CharCallback *callbacks, int num_callbacks)',
                'str write_ble_gatt_char(str uuid, str charUuid, str value)',
                'str write_ble_gatt_char_bytes(str uuid, str charUuid, const uint8 *data, uint64 length)',
                'str start_ble_gatt_rssi_polling(str uuid, int interval_ms, OnRssiFn *on_rssi)',
                'str stop_ble_gatt_rssi_polling(str uuid)',
                'str stop_ble_gatt_backend(str uuid)',
                'str create_ble_observer_backend(str config)',
                'str start_ble_observer_backend(str uuid, OnAdvertisementFn *on_advertisement)',
                'str stop_ble_observer_backend(str uuid)',
                'str discover_usb_serial_numbers()',
                'str create_usb_backend(str config)',
                'str start_usb_backend(str serial, OnDataFn *on_data)',
                'str write_usb_backend(str serial, str value)',
                'str stop_usb_backend(str serial)',
                'str discover_rfcomm_addresses(str name_prefix)',
                'str create_rfcomm_backend(str config)',
                'str start_rfcomm_backend(str address, OnDataFn *on_data)',
                'str write_rfcomm_backend(str address, const uint8 *data, uint64 length)',
                'str stop_rfcomm_backend(str address)',
                'str pump_rfcomm_events()',
            ],
            'Did not register expected koffi func signatures!'
        )
    }

    @test()
    protected static async registersExpectedKoffiProtoSignatures() {
        assert.isEqualDeep(
            this.koffiProtoCalls,
            [
                'void CharCallbackFn(uint8 *data, int length, double timestamp_sec)',
                'void OnDiscoveredFn(str uuid)',
                'void OnScannedFn(str uuid, str name)',
                'void OnConnectedFn(str uuid, str name)',
                'void OnLostFn()',
                'void OnReconnectFn()',
                'void OnDisconnectedFn()',
                'void OnRssiFn(int rssi)',
                'void OnDataFn(uint8 *data, uint64 length, double timestamp_sec)',
                'void OnAdvertisementFn(str advertisement_json)',
            ],
            'Did not register expected koffi proto signatures! Note that OnDataFn must declare length as uint64 to match the native size_t parameter!'
        )
    }

    @test()
    protected static async registersExpectedKoffiStructs() {
        assert.isEqualDeep(
            this.koffiStructCalls,
            [
                {
                    name: 'CharCallback',
                    fields: {
                        charUuid: 'str',
                        charName: 'str',
                        onData: {},
                    },
                },
            ],
            'Did not register CharCallback struct with expected fields!'
        )
    }

    @test()
    protected static async registersTypesBeforeFuncsThatReferenceThem() {
        assert.isEqualDeep(
            this.funcsRegisteredBeforeTypes,
            [],
            'Every proto and struct must be registered before the first func signature that references it!'
        )
    }

    @test()
    protected static async onConnectedReceivesPeripheral() {
        let received: NativePeripheral | undefined = undefined

        this.startBleGattBackend({
            onConnected: (peripheral: NativePeripheral) => {
                received = peripheral
            },
        })

        const peripheral = { uuid: this.generateId(), name: 'Muse-1234' }

        const registeredOnConnected = this.callsToStartBleGatt[0]
            .onConnected as (uuid: string, name: string) => void
        registeredOnConnected(peripheral.uuid, peripheral.name)

        assert.isEqualDeep(
            received,
            peripheral,
            'onConnected was not called with the peripheral!'
        )
    }

    @test()
    protected static async callsOnLostWhenConnectionIsLost() {
        let wasCalled = false

        this.startBleGattBackend({ onLost: () => (wasCalled = true) })

        const registeredOnLost = this.callsToStartBleGatt[0]
            .onLost as () => void
        registeredOnLost()

        assert.isTrue(wasCalled, 'Did not call onLost!')
    }

    @test()
    protected static async callsOnReconnectWhenReconnected() {
        let wasCalled = false

        this.startBleGattBackend({ onReconnect: () => (wasCalled = true) })

        const registeredOnReconnect = this.callsToStartBleGatt[0]
            .onReconnect as () => void
        registeredOnReconnect()

        assert.isTrue(wasCalled, 'Did not call onReconnect!')
    }

    @test()
    protected static async callsOnDisconnectedOnceDisconnected() {
        let wasCalled = false

        this.startBleGattBackend({ onDisconnected: () => (wasCalled = true) })

        const registeredOnDisconnected = this.callsToStartBleGatt[0]
            .onDisconnected as () => void
        registeredOnDisconnected()

        assert.isTrue(wasCalled, 'Did not call onDisconnected!')
    }

    @test()
    protected static async getInstanceReturnsASingleton() {
        assert.isEqual(LibndxAdapter.getInstance(), LibndxAdapter.getInstance())
    }

    @test()
    protected static canSetInstance() {
        const fake = new FakeLibndx()
        LibndxAdapter.setInstance(fake)
        assert.isEqual(LibndxAdapter.getInstance(), fake)
    }

    @test()
    protected static async startBleScanScansForNamePrefix() {
        const json = this.startBleScan()

        assert.isEqualDeep(
            {
                json,
                namePrefix: this.callsToStartBleScan[0]?.namePrefix,
            },
            { json: this.successfulResult, namePrefix: this.bleNamePrefix },
            'startBleScan did not scan for the name prefix!'
        )
    }

    @test()
    protected static async registersOneScanCallbackPerPrefixAcrossScans() {
        let numRegistered = 0
        LibndxAdapter.koffiRegister = ((fn: unknown) => {
            numRegistered++
            return fn
        }) as any

        this.startBleScan()
        this.instance.stopBleScan({ namePrefix: this.bleNamePrefix })
        this.startBleScan()
        this.instance.startBleScan({
            namePrefix: this.generateId(),
            onScanned: () => {},
        })

        assert.isEqual(
            numRegistered,
            2,
            'Did not register one scan callback per prefix across scans!'
        )
    }

    @test()
    protected static async reportsScansOnlyToTheLatestOnScanned() {
        const reports: string[] = []

        this.startBleScan(() => reports.push('earlier'))
        this.startBleScan(() => reports.push('latest'))
        this.nativeOnScanned(1)('UUID-1', 'Muse-1A2B')

        assert.isEqualDeep(
            reports,
            ['latest'],
            'Did not report scans only to the latest onScanned!'
        )
    }

    @test()
    protected static async stopsReportingScansOnceStopped() {
        const reports: string[] = []

        this.startBleScan((uuid) => reports.push(uuid))
        this.instance.stopBleScan({ namePrefix: this.bleNamePrefix })
        this.nativeOnScanned(0)('UUID-1', 'Muse-1A2B')

        assert.isEqualDeep(reports, [], 'Reported a scan after it was stopped!')
    }

    @test()
    protected static async startBleScanReportsUuidAndNameOfEachScan() {
        const scanned: [string, string][] = []

        this.startBleScan((uuid, name) => scanned.push([uuid, name]))

        const onScanned = this.callsToStartBleScan[0]?.onScanned as (
            uuid: string,
            name: string
        ) => void
        onScanned('UUID-1', 'Muse-1A2B')
        onScanned('UUID-2', 'Muse-3C4D')

        assert.isEqualDeep(
            scanned,
            [
                ['UUID-1', 'Muse-1A2B'],
                ['UUID-2', 'Muse-3C4D'],
            ],
            'startBleScan did not report uuid and name of each scan!'
        )
    }

    @test()
    protected static async stopBleScanStopsScanForNamePrefix() {
        const json = this.instance.stopBleScan({
            namePrefix: this.bleNamePrefix,
        })

        assert.isEqualDeep(
            { json, calls: this.callsToStopBleScan },
            { json: this.successfulResult, calls: [[this.bleNamePrefix]] },
            'stopBleScan did not stop scan for the name prefix!'
        )
    }

    @test()
    protected static async discoverBleUuidCallsBindingWithExpectedArgs() {
        this.discoverBleUuid()

        assert.isEqual(
            this.callsToDiscoverBle[0].namePrefix,
            this.bleNamePrefix,
            'discoverBleUuid did not pass expected namePrefix to binding!'
        )

        assert.isFunction(
            this.callsToDiscoverBle[0].onDiscovered,
            'discoverBleUuid did not pass an onDiscovered callback to the binding!'
        )
    }

    @test()
    protected static async discoverBleUuidReturnsJson() {
        const json = this.discoverBleUuid()

        assert.isEqualDeep(
            json,
            this.successfulResult,
            'discoverBleUuid did not return a JSON string!'
        )
    }

    @test()
    protected static async discoverBleUuidInvokesOnDiscoveredWithUuid() {
        let received: string | undefined

        this.discoverBleUuid((uuid: string) => {
            received = uuid
        })

        const discoveredUuid = this.generateId()
        const registeredOnDiscovered = this.callsToDiscoverBle[0]
            .onDiscovered as (uuid: string) => void
        registeredOnDiscovered(discoveredUuid)

        assert.isEqual(
            received,
            discoveredUuid,
            'onDiscovered was not invoked with discovered uuid!'
        )
    }

    @test()
    protected static async createBleGattBackendCallsBindingWithExpectedArgs() {
        this.createBleGattBackend()

        assert.isEqualDeep(
            this.callsToCreateBleGatt[0][0],
            JSON.stringify({ uuid: this.bleDeviceUuid }),
            'createBleGattBackend did not call binding with expected args!'
        )
    }

    @test()
    protected static async createBleGattBackendReturnsJson() {
        const json = this.createBleGattBackend()

        assert.isEqualDeep(
            json,
            this.successfulResult,
            'createBleGattBackend did not return a JSON string!'
        )
    }

    @test()
    protected static async startBleGattBackendCallsBindingWithExpectedArgs() {
        this.startBleGattBackend()

        const { uuid, charCallbacks } = this.callsToStartBleGatt[0]

        assert.isEqualDeep(
            { uuid, charCallbacks },
            { uuid: this.bleDeviceUuid, charCallbacks: this.charCallbacks },
            'startBleGattBackend did not call binding with expected args!'
        )
    }

    @test()
    protected static async startBleGattBackendRetainsCallbacksFromOtherBackends() {
        this.startUsbBackend()
        const usbOnData = this
            .callsToStartUsb[0][1] as RegisteredCallbackPointer

        this.startBleGattBackend()

        assert.isTrue(
            this.instance.getRegisteredCallbacks().includes(usbOnData),
            'startBleGattBackend discarded callbacks retained by other backends!'
        )
    }

    @test()
    protected static async startBleGattBackendRetainsCharCallbacksToPreventGc() {
        this.startBleGattBackend()

        const passedToBinding = this.callsToStartBleGatt[0]
            .charCallbacks as unknown as NativeCharCallback[]
        const retainedCallbacks = this.instance.getRegisteredCallbacks()

        assert.isTrue(
            retainedCallbacks.includes(passedToBinding[0].onData),
            'startBleGattBackend did not retain the registered char callbacks!'
        )
    }

    @test()
    protected static async startBleGattBackendReturnsJson() {
        const json = this.startBleGattBackend()

        assert.isEqualDeep(
            json,
            this.successfulResult,
            'startBleGattBackend did not return a JSON string!'
        )
    }

    @test()
    protected static async registerBleGattCharCallbacksCallsBindingWithExpectedArgs() {
        this.registerBleGattCharCallbacks()

        const call = this.callsToRegisterBleGattCharCallbacks[0]

        assert.isEqual(
            call.uuid,
            this.bleDeviceUuid,
            'registerBleGattCharCallbacks did not pass expected uuid to binding!'
        )

        assert.isEqual(
            call.numCallbacks,
            this.charCallbacks.length,
            'registerBleGattCharCallbacks did not pass expected callback count to binding!'
        )
    }

    @test()
    protected static async registerBleGattCharCallbacksRetainsCharCallbacksToPreventGc() {
        this.registerBleGattCharCallbacks()

        const passedToBinding = this.callsToRegisterBleGattCharCallbacks[0]
            .charCallbacks as NativeCharCallback[]
        const retainedCallbacks = this.instance.getRegisteredCallbacks()

        assert.isTrue(
            retainedCallbacks.includes(passedToBinding[0].onData),
            'registerBleGattCharCallbacks did not retain the registered char callbacks!'
        )
    }

    @test()
    protected static async registerBleGattCharCallbacksReturnsJson() {
        const json = this.registerBleGattCharCallbacks()

        assert.isEqualDeep(
            json,
            this.successfulResult,
            'registerBleGattCharCallbacks did not return a JSON string!'
        )
    }

    @test()
    protected static async writeBleGattCharCallsBindingWithExpectedArgs() {
        this.writeBleGattChar()

        assert.isEqualDeep(
            this.callsToWriteBleGatt[0],
            [
                this.bleDeviceUuid,
                this.bleCharacteristicUuid,
                this.bleValueToWrite,
            ],
            'writeBleGattChar did not call binding with expected args!'
        )
    }

    @test()
    protected static async writeBleGattCharPassesBufferAsRawBytes() {
        const value = Buffer.from([0x02, 0x00, 0x00, 0x01])

        const json = this.instance.writeBleGattChar({
            deviceUuid: this.bleDeviceUuid,
            charUuid: this.bleCharacteristicUuid,
            value,
        })

        assert.isEqualDeep(
            {
                json,
                text: this.callsToWriteBleGatt,
                bytes: this.callsToWriteBleGattBytes,
            },
            {
                json: this.successfulResult as typeof json,
                text: [],
                bytes: [
                    [
                        this.bleDeviceUuid,
                        this.bleCharacteristicUuid,
                        value,
                        value.length,
                    ],
                ],
            },
            'writeBleGattChar did not pass a buffer as raw bytes!'
        )
    }

    @test()
    protected static async writeBleGattCharReturnsJson() {
        const json = this.writeBleGattChar()

        assert.isEqualDeep(
            json,
            { status: 200 },
            'writeBleGattChar did not return a JSON string!'
        )
    }

    @test()
    protected static async startBleGattRssiPollingCallsBindingWithExpectedArgs() {
        this.startBleGattRssiPolling()

        const { uuid, intervalMs } = this.callsToStartBleGattRssiPolling[0]

        assert.isEqualDeep(
            { uuid, intervalMs },
            {
                uuid: this.bleDeviceUuid,
                intervalMs: this.bleGattRssiIntervalMs,
            },
            'startBleGattRssiPolling did not call binding with expected args!'
        )

        assert.isFunction(
            this.callsToStartBleGattRssiPolling[0].onRssi,
            'startBleGattRssiPolling did not pass an onRssi callback to the binding!'
        )
    }

    @test()
    protected static async startBleGattRssiPollingReturnsJson() {
        const json = this.startBleGattRssiPolling()

        assert.isEqualDeep(
            json,
            this.successfulResult,
            'startBleGattRssiPolling did not return a JSON string!'
        )
    }

    @test()
    protected static async startBleGattRssiPollingInvokesOnRssiWithRssiValue() {
        let received: number | undefined

        this.startBleGattRssiPolling((rssi: number) => {
            received = rssi
        })

        const registeredOnRssi = this.callsToStartBleGattRssiPolling[0]
            .onRssi as (rssi: number) => void
        registeredOnRssi(-72)

        assert.isEqual(received, -72, 'onRssi was not invoked with rssi value!')
    }

    @test()
    protected static async stopBleGattRssiPollingCallsBindingWithExpectedArgs() {
        this.stopBleGattRssiPolling()

        assert.isEqual(
            this.callsToStopBleGattRssiPolling[0][0],
            this.bleDeviceUuid,
            'stopBleGattRssiPolling did not call binding with expected args!'
        )
    }

    @test()
    protected static async stopBleGattRssiPollingReturnsJson() {
        const json = this.stopBleGattRssiPolling()

        assert.isEqualDeep(
            json,
            this.successfulResult,
            'stopBleGattRssiPolling did not return a JSON string!'
        )
    }

    @test()
    protected static async stopBleGattBackendCallsBindingWithExpectedArgs() {
        this.stopBleGattBackend()

        assert.isEqual(
            this.callsToStopBleGatt[0][0],
            this.bleDeviceUuid,
            'stopBleGattBackend did not call binding with expected args!'
        )
    }

    @test()
    protected static async stopBleGattBackendReturnsJson() {
        const json = this.stopBleGattBackend()

        assert.isEqualDeep(
            json,
            this.successfulResult,
            'stopBleGattBackend did not return a JSON string!'
        )
    }

    @test()
    protected static async createBleObserverBackendCallsBindingWithExpectedArgs() {
        this.createBleObserverBackend()

        assert.isEqualDeep(
            this.callsToCreateBleObserver[0][0],
            JSON.stringify({ uuid: this.bleDeviceUuid }),
            'createBleObserverBackend did not call binding with expected args!'
        )
    }

    @test()
    protected static async createBleObserverBackendReturnsJson() {
        const json = this.createBleObserverBackend()

        assert.isEqualDeep(
            json,
            this.successfulResult,
            'createBleObserverBackend did not return a JSON string!'
        )
    }

    @test()
    protected static async startBleObserverBackendCallsBindingWithExpectedArgs() {
        this.startBleObserverBackend()

        assert.isEqual(
            this.callsToStartBleObserver[0][0],
            this.bleDeviceUuid,
            'startBleObserverBackend did not call binding with expected args!'
        )
    }

    @test()
    protected static async startBleObserverBackendPassesOnAdvertisementCallbackToBinding() {
        this.startBleObserverBackend()

        assert.isFunction(
            this.callsToStartBleObserver[0][1],
            'startBleObserverBackend did not pass an onAdvertisement callback to the binding!'
        )
    }

    @test()
    protected static async startBleObserverBackendParsesJsonBeforeInvokingOnAdvertisement() {
        this.startBleObserverBackend()

        const registeredOnAdvertisement = this
            .callsToStartBleObserver[0][1] as unknown as (json: string) => void

        registeredOnAdvertisement(JSON.stringify(this.fakeAdvertisement))

        assert.isEqualDeep(
            this.receivedAdvertisement,
            this.fakeAdvertisement,
            'onAdvertisement was not invoked with the parsed advertisement!'
        )
    }

    @test()
    protected static async startBleObserverBackendPassesThroughNullOptionalFields() {
        this.startBleObserverBackend()

        const registeredOnAdvertisement = this
            .callsToStartBleObserver[0][1] as unknown as (json: string) => void

        const sparse: NativeAdvertisement = {
            ...this.fakeAdvertisement,
            localName: '',
            companyId: null,
            manufacturerData: '',
            serviceUuids: [],
            serviceData: {},
            rssi: null,
            txPowerLevel: null,
            isConnectable: false,
        }

        registeredOnAdvertisement(JSON.stringify(sparse))

        assert.isEqualDeep(
            this.receivedAdvertisement,
            sparse,
            'onAdvertisement did not pass through null optional fields!'
        )
    }

    @test()
    protected static async startBleObserverBackendRetainsOnAdvertisementCallbackToPreventGc() {
        this.startBleObserverBackend()

        const registeredOnAdvertisement = this.callsToStartBleObserver[0][1]
        const retainedCallbacks = this.instance.getRegisteredCallbacks()

        assert.isTrue(
            retainedCallbacks.includes(registeredOnAdvertisement),
            'startBleObserverBackend did not retain the registered onAdvertisement callback!'
        )
    }

    @test()
    protected static async startBleObserverBackendReturnsJson() {
        const json = this.startBleObserverBackend()

        assert.isEqualDeep(
            json,
            this.successfulResult,
            'startBleObserverBackend did not return a JSON string!'
        )
    }

    @test()
    protected static async stopBleObserverBackendCallsBindingWithExpectedArgs() {
        this.stopBleObserverBackend()

        assert.isEqual(
            this.callsToStopBleObserver[0][0],
            this.bleDeviceUuid,
            'stopBleObserverBackend did not call binding with expected args!'
        )
    }

    @test()
    protected static async stopBleObserverBackendReturnsJson() {
        const json = this.stopBleObserverBackend()

        assert.isEqualDeep(
            json,
            this.successfulResult,
            'stopBleObserverBackend did not return a JSON string!'
        )
    }

    @test()
    protected static async createUsbBackendCallsBindingWithExpectedArgs() {
        this.createUsbBackend()

        assert.isEqualDeep(
            this.callsToCreateUsb[0][0],
            JSON.stringify({ serial_number: this.usbSerialNumber }),
            'createUsbBackend did not call binding with expected args!'
        )
    }

    @test()
    protected static async createUsbBackendPassesBaudRateAndRtsCtsFlowControl() {
        this.instance.createUsbBackend({
            serialNumber: this.usbSerialNumber,
            baudRate: 1000000,
            usesRtsCts: true,
        })

        assert.isEqualDeep(
            JSON.parse(this.callsToCreateUsb[0][0]),
            {
                serial_number: this.usbSerialNumber,
                baud_rate: 1000000,
                flow_control: 'rts_cts',
            },
            'createUsbBackend did not pass baud rate and RTS/CTS flow control!'
        )
    }

    @test()
    protected static async createUsbBackendLeavesFlowControlToNativeDefaultWithoutRtsCts() {
        this.instance.createUsbBackend({
            serialNumber: this.usbSerialNumber,
            usesRtsCts: false,
        })

        assert.isEqualDeep(
            JSON.parse(this.callsToCreateUsb[0][0]),
            { serial_number: this.usbSerialNumber },
            'createUsbBackend should not have passed a flow control!'
        )
    }

    @test()
    protected static async discoverUsbSerialNumbersReturnsSerialNumbersFromBinding() {
        this.fakeDiscoverUsbResult = {
            status: 200,
            serial_numbers: ['AAAA1111', 'ZZZZ9999'],
        }

        assert.isEqualDeep(
            this.instance.discoverUsbSerialNumbers(),
            { status: 200, serialNumbers: ['AAAA1111', 'ZZZZ9999'] },
            'discoverUsbSerialNumbers did not return serial numbers from binding!'
        )
    }

    @test()
    protected static async discoverUsbSerialNumbersReturnsErrorFromBinding() {
        this.fakeDiscoverUsbResult = { status: 500, error: 'no /dev' }

        const { status, error } = this.instance.discoverUsbSerialNumbers()

        assert.isEqualDeep(
            { status, error },
            { status: 500, error: 'no /dev' },
            'discoverUsbSerialNumbers did not return error from binding!'
        )
    }

    @test()
    protected static async createUsbBackendReturnsJson() {
        const json = this.createUsbBackend()

        assert.isEqualDeep(
            json,
            this.successfulResult,
            'createUsbBackend did not return a JSON string!'
        )
    }

    @test()
    protected static async startUsbBackendCallsBindingWithExpectedArgs() {
        this.startUsbBackend()

        assert.isEqual(
            this.callsToStartUsb[0][0],
            this.usbSerialNumber,
            'startUsbBackend did not call binding with expected args!'
        )
    }

    @test()
    protected static async startUsbBackendPassesOnDataCallbackToBinding() {
        this.startUsbBackend()

        assert.isFunction(
            this.callsToStartUsb[0][1],
            'startUsbBackend did not pass an onData callback to the binding!'
        )
    }

    @test()
    protected static async startUsbBackendDecodesRawPointerBeforeInvokingOnData() {
        this.startUsbBackend()

        const registeredOnData = this
            .callsToStartUsb[0][1] as unknown as OnDataCallback

        const fakePointer = 49611948672n
        registeredOnData(fakePointer, 3, 123.456)

        assert.isEqualDeep(
            this.koffiDecodeCalls![0],
            [fakePointer, 'uint8_t', 3],
            'onData did not decode the raw pointer via koffi.decode!'
        )

        assert.isEqualDeep(
            {
                receivedData: this.receivedUsbData,
                receivedLength: this.receivedUsbLength,
                receivedTimestamp: this.receivedTimestampSec,
            },
            {
                receivedData: Buffer.from(this.fakeDecodedData!),
                receivedLength: 3,
                receivedTimestamp: 123.456,
            },
            'onData was not invoked with the decoded Buffer, length, and timestampSec!'
        )

        assert.isTrue(
            Buffer.isBuffer(this.receivedUsbData),
            'onData was not invoked with a real Buffer instance!'
        )
    }

    @test()
    protected static async startUsbBackendRetainsOnDataCallbackToPreventGc() {
        this.startUsbBackend()

        const registeredOnData = this.callsToStartUsb[0][1]
        const retainedCallbacks = this.instance.getRegisteredCallbacks()

        assert.isTrue(
            retainedCallbacks.includes(registeredOnData),
            'startUsbBackend did not retain the registered onData callback! Without a reference kept alive, koffi will garbage collect the callback and the native backend will stop invoking it after the first sample.'
        )
    }

    @test()
    protected static async startUsbBackendReturnsJson() {
        const json = this.startUsbBackend()

        assert.isEqualDeep(
            json,
            this.successfulResult,
            'startUsbBackend did not return a JSON string!'
        )
    }

    @test()
    protected static async writeUsbBackendCallsBindingWithExpectedArgs() {
        this.writeUsbBackend()

        assert.isEqualDeep(
            this.callsToWriteUsb[0],
            [this.usbSerialNumber, this.usbValueToWrite],
            'writeUsbBackend did not call binding with expected args!'
        )
    }

    @test()
    protected static async writeUsbBackendReturnsJson() {
        const json = this.writeUsbBackend()

        assert.isEqualDeep(
            json,
            this.successfulResult,
            'writeUsbBackend did not return a JSON string!'
        )
    }

    @test()
    protected static async stopUsbBackendCallsBindingWithExpectedArgs() {
        this.stopUsbBackend()

        assert.isEqual(
            this.callsToStopUsb[0][0],
            this.usbSerialNumber,
            'stopUsbBackend did not call binding with expected args!'
        )
    }

    @test()
    protected static async stopUsbBackendReturnsJson() {
        const json = this.stopUsbBackend()

        assert.isEqualDeep(
            json,
            this.successfulResult,
            'stopUsbBackend did not return a JSON string!'
        )
    }

    @test()
    protected static async discoverRfcommAddressesPassesNamePrefixToBinding() {
        this.instance.discoverRfcommAddresses({
            namePrefix: this.rfcommNamePrefix,
        })

        assert.isEqualDeep(
            this.callsToDiscoverRfcomm[0],
            [this.rfcommNamePrefix],
            'discoverRfcommAddresses did not call binding with expected args!'
        )
    }

    @test()
    protected static async discoverRfcommAddressesReturnsAddressesFromBinding() {
        this.fakeDiscoverRfcommResult = {
            status: 200,
            addresses: ['a0-e6-f8-a5-60-bf', 'a0-e6-f8-a5-69-9a'],
        }

        assert.isEqualDeep(
            this.instance.discoverRfcommAddresses({
                namePrefix: this.rfcommNamePrefix,
            }),
            {
                status: 200,
                addresses: ['a0-e6-f8-a5-60-bf', 'a0-e6-f8-a5-69-9a'],
            },
            'discoverRfcommAddresses did not return addresses from binding!'
        )
    }

    @test()
    protected static async discoverRfcommAddressesReturnsErrorFromBinding() {
        this.fakeDiscoverRfcommResult = { status: 500, error: 'powered off' }

        const { status, error } = this.instance.discoverRfcommAddresses({
            namePrefix: this.rfcommNamePrefix,
        })

        assert.isEqualDeep(
            { status, error },
            { status: 500, error: 'powered off' },
            'discoverRfcommAddresses did not return error from binding!'
        )
    }

    @test()
    protected static async createRfcommBackendCallsBindingWithExpectedArgs() {
        this.createRfcommBackend()

        assert.isEqualDeep(
            JSON.parse(this.callsToCreateRfcomm[0][0]),
            { address: this.rfcommAddress },
            'createRfcommBackend did not call binding with expected args!'
        )
    }

    @test()
    protected static async createRfcommBackendPassesPort() {
        this.instance.createRfcommBackend({
            address: this.rfcommAddress,
            port: 3,
        })

        assert.isEqualDeep(
            JSON.parse(this.callsToCreateRfcomm[0][0]),
            { address: this.rfcommAddress, port: 3 },
            'createRfcommBackend did not pass port!'
        )
    }

    @test()
    protected static async createRfcommBackendReturnsJson() {
        assert.isEqualDeep(
            this.createRfcommBackend(),
            this.successfulResult,
            'createRfcommBackend did not return a JSON string!'
        )
    }

    @test()
    protected static async startRfcommBackendCallsBindingWithExpectedArgs() {
        this.startRfcommBackend()

        assert.isEqual(
            this.callsToStartRfcomm[0][0],
            this.rfcommAddress,
            'startRfcommBackend did not call binding with expected args!'
        )
    }

    @test()
    protected static async startRfcommBackendDecodesRawPointerBeforeInvokingOnData() {
        this.startRfcommBackend()

        const registeredOnData = this
            .callsToStartRfcomm[0][1] as unknown as OnDataCallback

        const fakePointer = 49611948672n
        registeredOnData(fakePointer, 3, 123.456)

        assert.isEqualDeep(
            {
                decodeCall: this.koffiDecodeCalls![0],
                receivedData: this.receivedUsbData,
                receivedLength: this.receivedUsbLength,
                receivedTimestamp: this.receivedTimestampSec,
            },
            {
                decodeCall: [fakePointer, 'uint8_t', 3],
                receivedData: Buffer.from(this.fakeDecodedData!),
                receivedLength: 3,
                receivedTimestamp: 123.456,
            },
            'onData was not invoked with the decoded Buffer, length, and timestampSec!'
        )
    }

    @test()
    protected static async startRfcommBackendRetainsOnDataCallbackToPreventGc() {
        this.startRfcommBackend()

        const registeredOnData = this.callsToStartRfcomm[0][1]

        assert.isTrue(
            this.instance.getRegisteredCallbacks().includes(registeredOnData),
            'startRfcommBackend did not retain the registered onData callback!'
        )
    }

    @test()
    protected static async startRfcommBackendReturnsJson() {
        assert.isEqualDeep(
            this.startRfcommBackend(),
            this.successfulResult,
            'startRfcommBackend did not return a JSON string!'
        )
    }

    @test()
    protected static async writeRfcommBackendPassesBytesAndLengthToBinding() {
        this.writeRfcommBackend()

        assert.isEqualDeep(
            this.callsToWriteRfcomm[0],
            [
                this.rfcommAddress,
                this.rfcommDataToWrite,
                this.rfcommDataToWrite.length,
            ],
            'writeRfcommBackend did not call binding with expected args!'
        )
    }

    @test()
    protected static async writeRfcommBackendReturnsJson() {
        assert.isEqualDeep(
            this.writeRfcommBackend(),
            this.successfulResult,
            'writeRfcommBackend did not return a JSON string!'
        )
    }

    @test()
    protected static async stopRfcommBackendCallsBindingWithExpectedArgs() {
        this.stopRfcommBackend()

        assert.isEqualDeep(
            this.callsToStopRfcomm[0],
            [this.rfcommAddress],
            'stopRfcommBackend did not call binding with expected args!'
        )
    }

    @test()
    protected static async startRfcommBackendPumpsRfcommEventsEveryTenMs() {
        this.startRfcommBackend()

        const { callback, ms } = this.callsToSetInterval[0] ?? {}
        callback?.()

        assert.isEqualDeep(
            { ms, numCallsToPump: this.numCallsToPumpRfcommEvents },
            { ms: 10, numCallsToPump: 1 },
            'Did not pump rfcomm events every 10ms! IOBluetooth only delivers incoming data on the main run loop, which node never runs.'
        )
    }

    @test()
    protected static async pumpsOnceForSeveralRfcommBackends() {
        this.startRfcommBackend()
        this.instance.startRfcommBackend({
            address: this.generateId(),
            onData: this.usbOnDataCallback,
        })

        assert.isLength(
            this.callsToSetInterval,
            1,
            'Should pump rfcomm events only once for several backends!'
        )
    }

    @test()
    protected static async doesNotPumpWhenRfcommBackendFailsToStart() {
        this.fakeStartRfcommResult = { status: 500, error: 'timeout' }

        this.startRfcommBackend()

        assert.isLength(
            this.callsToSetInterval,
            0,
            'Should not pump rfcomm events for a backend that failed to start!'
        )
    }

    @test()
    protected static async stopsPumpingOnceLastRfcommBackendStops() {
        const otherAddress = this.generateId()

        this.startRfcommBackend()
        this.instance.startRfcommBackend({
            address: otherAddress,
            onData: this.usbOnDataCallback,
        })

        this.stopRfcommBackend()
        const numClearsWhileOneRuns = this.callsToClearInterval.length

        this.instance.stopRfcommBackend({ address: otherAddress })

        assert.isEqualDeep(
            {
                numClearsWhileOneRuns,
                cleared: this.callsToClearInterval,
            },
            { numClearsWhileOneRuns: 0, cleared: [this.fakeInterval] },
            'Did not stop pumping once the last rfcomm backend stopped!'
        )
    }

    @test()
    protected static async stopRfcommBackendReturnsJson() {
        assert.isEqualDeep(
            this.stopRfcommBackend(),
            this.successfulResult,
            'stopRfcommBackend did not return a JSON string!'
        )
    }

    private static nativeOnScanned(call: number) {
        return this.callsToStartBleScan[call]?.onScanned as (
            uuid: string,
            name: string
        ) => void
    }

    private static startBleScan(
        onScanned?: (uuid: string, name: string) => void
    ) {
        return this.instance.startBleScan({
            namePrefix: this.bleNamePrefix,
            onScanned: onScanned ?? (() => {}),
        })
    }

    private static discoverBleUuid(onDiscovered?: (uuid: string) => void) {
        return this.instance.discoverBleUuid({
            namePrefix: this.bleNamePrefix,
            onDiscovered: onDiscovered ?? (() => {}),
        })
    }

    private static createBleGattBackend() {
        return this.instance.createBleGattBackend({
            deviceUuid: this.bleDeviceUuid,
        })
    }

    private static startBleGattBackend(options?: Partial<StartBleGattOptions>) {
        return this.instance.startBleGattBackend({
            deviceUuid: this.bleDeviceUuid,
            onConnected: () => {},
            onLost: () => {},
            onReconnect: () => {},
            onDisconnected: () => {},
            charCallbacks: this.charCallbacks,
            ...options,
        })
    }

    private static registerBleGattCharCallbacks() {
        return this.instance.registerBleGattCharCallbacks({
            deviceUuid: this.bleDeviceUuid,
            charCallbacks: this.charCallbacks,
        })
    }

    private static writeBleGattChar() {
        return this.instance.writeBleGattChar({
            deviceUuid: this.bleDeviceUuid,
            charUuid: this.bleCharacteristicUuid,
            value: this.bleValueToWrite,
        })
    }

    private static startBleGattRssiPolling(onRssi?: (rssi: number) => void) {
        return this.instance.startBleGattRssiPolling({
            deviceUuid: this.bleDeviceUuid,
            intervalMs: this.bleGattRssiIntervalMs,
            onRssi: onRssi ?? (() => {}),
        })
    }

    private static stopBleGattRssiPolling() {
        return this.instance.stopBleGattRssiPolling({
            deviceUuid: this.bleDeviceUuid,
        })
    }

    private static stopBleGattBackend() {
        return this.instance.stopBleGattBackend({
            deviceUuid: this.bleDeviceUuid,
        })
    }

    private static stopBleObserverBackend() {
        return this.instance.stopBleObserverBackend({
            deviceUuid: this.bleDeviceUuid,
        })
    }

    private static createBleObserverBackend() {
        return this.instance.createBleObserverBackend({
            deviceUuid: this.bleDeviceUuid,
        })
    }

    private static startBleObserverBackend() {
        return this.instance.startBleObserverBackend({
            deviceUuid: this.bleDeviceUuid,
            onAdvertisement: this.onAdvertisement,
        })
    }

    private static createUsbBackend() {
        return this.instance.createUsbBackend({
            serialNumber: this.usbSerialNumber,
        })
    }

    private static startUsbBackend() {
        return this.instance.startUsbBackend({
            serialNumber: this.usbSerialNumber,
            onData: this.usbOnDataCallback,
        })
    }

    private static writeUsbBackend() {
        return this.instance.writeUsbBackend({
            serialNumber: this.usbSerialNumber,
            value: this.usbValueToWrite,
        })
    }

    private static stopUsbBackend() {
        return this.instance.stopUsbBackend({
            serialNumber: this.usbSerialNumber,
        })
    }

    private static createRfcommBackend() {
        return this.instance.createRfcommBackend({
            address: this.rfcommAddress,
        })
    }

    private static startRfcommBackend() {
        return this.instance.startRfcommBackend({
            address: this.rfcommAddress,
            onData: this.usbOnDataCallback,
        })
    }

    private static writeRfcommBackend() {
        return this.instance.writeRfcommBackend({
            address: this.rfcommAddress,
            data: this.rfcommDataToWrite,
        })
    }

    private static stopRfcommBackend() {
        return this.instance.stopRfcommBackend({
            address: this.rfcommAddress,
        })
    }

    private static FakeBindings(): LibndxBindings {
        return {
            discover_ble_uuid: (args: any) => {
                this.callsToDiscoverBle.push({
                    namePrefix: args[0],
                    onDiscovered: args[1],
                })
                return JSON.stringify(this.successfulResult)
            },
            start_ble_scan: (args: any) => {
                this.callsToStartBleScan.push({
                    namePrefix: args[0],
                    onScanned: args[1],
                })
                return JSON.stringify(this.successfulResult)
            },
            stop_ble_scan: (args) => {
                this.callsToStopBleScan.push(args)
                return JSON.stringify(this.successfulResult)
            },
            create_ble_gatt_backend: (args) => {
                this.callsToCreateBleGatt.push(args)
                return JSON.stringify(this.successfulResult)
            },
            start_ble_gatt_backend: (args: any) => {
                this.callsToStartBleGatt.push({
                    uuid: args[0],
                    onConnected: args[1],
                    onLost: args[2],
                    onReconnect: args[3],
                    onDisconnected: args[4],
                    charCallbacks: args[5],
                })
                return JSON.stringify(this.successfulResult)
            },
            register_ble_gatt_char_callbacks: (args: any) => {
                this.callsToRegisterBleGattCharCallbacks.push({
                    uuid: args[0],
                    charCallbacks: args[1],
                    numCallbacks: args[2],
                })
                return JSON.stringify(this.successfulResult)
            },
            write_ble_gatt_char: (args) => {
                this.callsToWriteBleGatt.push(args)
                return JSON.stringify(this.successfulResult)
            },
            write_ble_gatt_char_bytes: (args) => {
                this.callsToWriteBleGattBytes.push(args)
                return JSON.stringify(this.successfulResult)
            },
            start_ble_gatt_rssi_polling: (args) => {
                this.callsToStartBleGattRssiPolling.push({
                    uuid: args[0],
                    intervalMs: args[1],
                    onRssi: args[2],
                })
                return JSON.stringify(this.successfulResult)
            },
            stop_ble_gatt_rssi_polling: (args) => {
                this.callsToStopBleGattRssiPolling.push(args)
                return JSON.stringify(this.successfulResult)
            },
            stop_ble_gatt_backend: (args) => {
                this.callsToStopBleGatt.push(args)
                return JSON.stringify(this.successfulResult)
            },
            create_ble_observer_backend: (args) => {
                this.callsToCreateBleObserver.push(args)
                return JSON.stringify(this.successfulResult)
            },
            start_ble_observer_backend: (args: any) => {
                this.callsToStartBleObserver.push(args)
                return JSON.stringify(this.successfulResult)
            },
            stop_ble_observer_backend: (args) => {
                this.callsToStopBleObserver.push(args)
                return JSON.stringify(this.successfulResult)
            },
            discover_usb_serial_numbers: () =>
                JSON.stringify(this.fakeDiscoverUsbResult),
            create_usb_backend: (args) => {
                this.callsToCreateUsb.push(args)
                return JSON.stringify(this.successfulResult)
            },
            start_usb_backend: (args: any) => {
                this.callsToStartUsb.push(args)
                return JSON.stringify(this.successfulResult)
            },
            write_usb_backend: (args) => {
                this.callsToWriteUsb.push(args)
                return JSON.stringify(this.successfulResult)
            },
            stop_usb_backend: (args) => {
                this.callsToStopUsb.push(args)
                return JSON.stringify(this.successfulResult)
            },
            discover_rfcomm_addresses: (args) => {
                this.callsToDiscoverRfcomm.push(args)
                return JSON.stringify(this.fakeDiscoverRfcommResult)
            },
            create_rfcomm_backend: (args) => {
                this.callsToCreateRfcomm.push(args)
                return JSON.stringify(this.successfulResult)
            },
            start_rfcomm_backend: (args: any) => {
                this.callsToStartRfcomm.push(args)
                return JSON.stringify(this.fakeStartRfcommResult)
            },
            write_rfcomm_backend: (args) => {
                this.callsToWriteRfcomm.push(args)
                return JSON.stringify(this.successfulResult)
            },
            stop_rfcomm_backend: (args) => {
                this.callsToStopRfcomm.push(args)
                return JSON.stringify(this.successfulResult)
            },
            pump_rfcomm_events: () => {
                this.numCallsToPumpRfcommEvents++
                return JSON.stringify(this.successfulResult)
            },
        }
    }

    private static resetCallsToFakeBindings() {
        this.callsToDiscoverBle.length = 0
        this.callsToStartBleScan.length = 0
        this.callsToStopBleScan.length = 0
        this.callsToCreateBleGatt.length = 0
        this.callsToStartBleGatt.length = 0
        this.callsToRegisterBleGattCharCallbacks.length = 0
        this.callsToWriteBleGatt.length = 0
        this.callsToWriteBleGattBytes.length = 0
        this.callsToStopBleGatt.length = 0
        this.callsToStartBleGattRssiPolling.length = 0
        this.callsToStopBleGattRssiPolling.length = 0
        this.callsToCreateBleObserver.length = 0
        this.callsToStartBleObserver.length = 0
        this.callsToStopBleObserver.length = 0
        this.callsToCreateUsb.length = 0
        this.callsToStartUsb.length = 0
        this.callsToWriteUsb.length = 0
        this.callsToStopUsb.length = 0
        this.callsToDiscoverRfcomm.length = 0
        this.callsToCreateRfcomm.length = 0
        this.callsToStartRfcomm.length = 0
        this.callsToWriteRfcomm.length = 0
        this.callsToStopRfcomm.length = 0
        this.numCallsToPumpRfcommEvents = 0
        this.fakeStartRfcommResult = { status: 200 }
    }

    private static setFakeIntervals() {
        this.callsToSetInterval.length = 0
        this.callsToClearInterval.length = 0

        LibndxAdapter.setInterval = ((callback: () => void, ms?: number) => {
            this.callsToSetInterval.push({ callback, ms })
            return this.fakeInterval
        }) as unknown as typeof setInterval

        LibndxAdapter.clearInterval = ((interval: unknown) => {
            this.callsToClearInterval.push(interval)
        }) as typeof clearInterval
    }

    private static clearAndFakeFfi() {
        delete this.koffiLoadPath
        this.koffiFuncSignatures = []
        this.koffiProtoCalls = []
        this.koffiStructCalls = []
        this.koffiDecodeCalls = []
        this.koffiCalls = []
        LibndxAdapter.resetKoffiCache()
        this.fakeKoffiLoad()
        this.fakeKoffiRegister()
        this.fakeKoffiProto()
        this.fakeKoffiPointer()
        this.fakeKoffiStruct()
        this.fakeKoffiDecode()
    }

    private static fakeKoffiDecode() {
        this.fakeDecodedData = [1, 2, 3]

        LibndxAdapter.koffiDecode = ((...args: unknown[]) => {
            this.koffiDecodeCalls!.push(args)
            return this.fakeDecodedData
        }) as any
    }

    private static fakeKoffiRegister() {
        LibndxAdapter.koffiRegister = (fn) => fn as any
    }

    private static fakeKoffiPointer() {
        LibndxAdapter.koffiPointer = (() => ({})) as any
    }

    private static fakeKoffiProto() {
        LibndxAdapter.koffiProto = ((sig: string) => {
            this.koffiProtoCalls!.push(sig)
            this.koffiCalls!.push({
                kind: 'type',
                name: sig.match(/\w+\s+(\w+)\s*\(/)![1],
                signature: sig,
            })
            return {} as any
        }) as any
    }

    private static fakeKoffiStruct() {
        LibndxAdapter.koffiStruct = ((name: string, fields: object) => {
            this.koffiStructCalls!.push({ name, fields })
            this.koffiCalls!.push({ kind: 'type', name, signature: name })
            return {} as any
        }) as any
    }

    private static fakeKoffiLoad() {
        LibndxAdapter.koffiLoad = (path) => {
            this.koffiLoadPath = path as string
            return {
                func: (sig: string) => {
                    this.koffiFuncSignatures!.push(sig)
                    this.koffiCalls!.push({
                        kind: 'func',
                        name: sig.match(/\w+\s+(\w+)\s*\(/)![1],
                        signature: sig,
                    })

                    if (this.shouldThrowWhenLoadingBindings) {
                        throw new Error(this.fakeErrorMessage)
                    }

                    const name = sig.match(
                        /\w+\s+(\w+)\s*\(/
                    )![1] as keyof LibndxBindings
                    return (...args: unknown[]) =>
                        (this.fakeBindings[name] as (a: unknown) => string)(
                            args
                        )
                },
            } as any
        }
    }

    private static get funcsRegisteredBeforeTypes() {
        const violations: string[] = []

        this.koffiCalls!.forEach((call, idx) => {
            if (call.kind !== 'func') {
                return
            }

            const referenced: string[] =
                call.signature.match(this.koffiTypeName) ?? []

            referenced.forEach((typeName) => {
                const registeredAt = this.koffiCalls!.findIndex(
                    (c) => c.kind === 'type' && c.name === typeName
                )

                if (registeredAt === -1 || registeredAt > idx) {
                    violations.push(`${typeName} referenced by ${call.name}`)
                }
            })
        })

        return violations
    }

    private static get koffiTypeName() {
        return /\b(?:\w+Fn|CharCallback)\b/g
    }

    private static get failedToLoadError() {
        return `
            \n -----------------------------------
            \n Failed to load libndx! Tried to load from: 
            \n     ${this.libndxPath}
            \n Instructions to save your day (on MacOS):
            \n     1. git clone https://github.com/neurodevs/libndx.git
            \n     2. cd libndx && cmake -S . -B build && cmake --build build
            \n     3. sudo cp build/libndx.dylib /opt/local/lib/
            \n     4. Try whatever you were doing again!
            \n Modify step 3 for your OS if you are not on MacOS.
            \n If you're still unsure, ask an LLM with this error and your OS. 
            \n You could also post an issue on the repo:
            \n     https://github.com/neurodevs/ndx-native/issues
            \n Good luck!
            \n @ericthecurious
            \n -----------------------------------
            \n Original error: ${this.fakeErrorMessage}
            \n
        `.replace(/\s+/g, '')
    }

    private static resetInstance() {
        LibndxAdapter.resetInstance()
    }

    private static LibndxAdapter() {
        return LibndxAdapter.getInstance() as SpyLibndx
    }
}

type OnDataCallback = (
    data: unknown,
    length: number,
    timestampSec: number
) => void

interface KoffiCall {
    kind: 'type' | 'func'
    name: string
    signature: string
}
