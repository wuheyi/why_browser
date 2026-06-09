export const PLATFORM_LABEL = {
    qunar: '去哪儿',
    jd: '京东',
    ctrip: '携程',
    tongcheng: '同程',
    fliggy: '飞猪'
};
export const ALL_PLATFORMS = ['qunar', 'jd', 'ctrip', 'tongcheng', 'fliggy'];
export const METRO_PREFERRED_CODES = new Set(['BJS', 'SHA', 'WUH']);
export const FLIGHT_SNAPSHOT_SELECTORS = {
    qunar: ['.m-airfly-lst', '.b-airfly'],
    jd: ['body'],
    ctrip: ['.flight-list', '.flight-item'],
    tongcheng: ['.dataListContainer', '.flight-item'],
    fliggy: ['#J_FlightListBox', '.flight-list-box', '.flight-list-item']
};
//# sourceMappingURL=types.js.map