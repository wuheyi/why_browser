export const BODY_SELECTOR = 'body';
export const PLATFORM_DOM = {
    ctrip: {
        homeUrl: 'https://flights.ctrip.com/',
        listSelector: '.flight-list',
        rowSelector: '.flight-item',
        resultWrapperSelector: '.result-wrapper'
    },
    fliggy: {
        homeUrl: 'https://www.fliggy.com/?tab=flight&_er_static=true',
        notifyCloseSelectors: [
            '#J_Flight_Notify_Close_Btn',
            '.flight-notify-panel-container #J_Flight_Notify_Close_Btn',
            '.flight-notify-panel-container .notify-button'
        ],
        notifyVisibleSelectors: [
            '.flight-notify-panel-container .notify-panel-dialog',
            '#J_Flight_Notify_Close_Btn',
            '.flight-notify-panel-container .notify-button'
        ],
        notifyConfirmTexts: ['我知道了', '知道了']
    },
    jd: {
        homeUrl: 'https://jipiao.m.jd.com/',
        cityPathFragment: '/city',
        citySearchSelector: 'input',
        citySearchPlaceholder: '城市/机场/中英文或拼音',
        datePickerTriggerTexts: ['更多 日期', '更多日期'],
        defaultDepartureRef: 'e2',
        defaultArrivalRef: 'e4',
        defaultSearchRef: 'e10',
        searchButtonText: '飞机票查询'
    },
    qunar: {
        listSelector: '.m-airfly-lst',
        pagerSelector: '.m-page',
        pagerNoAttribute: 'data-pager-pageno',
        rowSelector: 'div.b-airfly'
    },
    tongcheng: {
        listSelector: '.dataListContainer'
    }
};
export const WAIT_MS = {
    afterShortInputFocus: 180,
    afterFliggyPopupSelectorClick: 320,
    afterFliggyPopupEscape: 180,
    afterJdCalendarOpen: 2300,
    afterJdCalendarScroll: 450,
    afterJdCityInput: 900,
    afterJdCityPanelClick: 1400,
    afterJdCitySelected: 2200,
    afterJdDateSelected: 8500,
    afterJdSearch: 8500,
    afterQunarPagerClick: 2500,
    ctripHomeLoad: 4500,
    ctripHomeToResultLoad: 7000,
    ctripInitialLoad: 6500,
    ctripRetryLoadFast: 3000,
    ctripRetryLoadSlow: 5000,
    ctripRowPoll: 1500,
    ctripScrollSettle: 1800,
    fliggyHomeLoad: 5000,
    fliggyInitialLoad: 7000,
    fliggyPopupPollFast: 260,
    fliggyPopupPollSlow: 120,
    fliggyRetryLoad: 3000,
    jdHomeLoad: 6000,
    jdCityPanelPoll: 500,
    jdValidationPollFast: 1200,
    jdValidationPollSlow: 2000,
    jdRetryBroadSnapshot: 2500,
    qunarInitialLoad: 7000,
    qunarPagerPoll: 1200,
    qunarRetryLoadFast: 3000,
    qunarRetryLoadSlow: 5000,
    qunarRowPoll: 1500,
    tongchengInitialLoad: 6500,
    tongchengRetryLoadFast: 3000,
    tongchengRetryLoadSlow: 5000
};
export const RETRIES = {
    ctripRowPoll: 4,
    ctripScroll: 6,
    ctripStableScrollRounds: 2,
    fliggyPopupFastPollRounds: 3,
    fliggyPopupDismissPoll: 10,
    jdCalendarScroll: 8,
    jdCityPanelSnapshot: 8,
    jdCityResultFallback: 4,
    jdCityResultRetry: 6,
    jdRouteDateValidation: 14,
    jdValidationFastPollRounds: 3,
    qunarPagerPoll: 4,
    qunarRowPoll: 4,
    qunarRowPollAfterPager: 3
};
export const SCROLL_AMOUNT = {
    ctripLazyLoad: 3200,
    jdCalendar: 1600
};
export const INPUT_ACTION = {
    enterKey: 'Enter',
    escapeKey: 'Escape',
    touchPointer: 'touch'
};
export const SNAPSHOT_PRESET = {
    broad: {
        fullPage: true,
        maxChars: 120000,
        maxRefs: 400,
        interactive: false,
        compact: false
    },
    deepFlightList: {
        fullPage: true,
        maxChars: 220000,
        maxRefs: 1200,
        interactive: false,
        compact: false,
        depth: 12
    },
    fliggyPopup: {
        fullPage: true,
        maxChars: 32000
    },
    jdCalendar: {
        fullPage: true,
        maxChars: 180000,
        maxRefs: 900,
        interactive: false,
        compact: false,
        depth: 12
    },
    jdCityPanel: {
        fullPage: true,
        maxChars: 120000,
        maxRefs: 500
    },
    jdCityPanelCompact: {
        fullPage: true,
        maxChars: 50000,
        maxRefs: 300
    },
    jdHome: {
        fullPage: true,
        maxChars: 30000,
        maxRefs: 250
    },
    jdHomeWide: {
        fullPage: true,
        maxChars: 30000
    },
    jdInitialDatePicker: {
        fullPage: true,
        maxChars: 60000,
        maxRefs: 400
    },
    jdRouteValidation: {
        fullPage: true,
        maxChars: 38000
    }
};
//# sourceMappingURL=siteConfig.js.map