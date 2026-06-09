export declare const BODY_SELECTOR = "body";
export declare const PLATFORM_DOM: {
    readonly ctrip: {
        readonly homeUrl: "https://flights.ctrip.com/";
        readonly listSelector: ".flight-list";
        readonly rowSelector: ".flight-item";
        readonly resultWrapperSelector: ".result-wrapper";
    };
    readonly fliggy: {
        readonly homeUrl: "https://www.fliggy.com/?tab=flight&_er_static=true";
        readonly notifyCloseSelectors: readonly ["#J_Flight_Notify_Close_Btn", ".flight-notify-panel-container #J_Flight_Notify_Close_Btn", ".flight-notify-panel-container .notify-button"];
        readonly notifyVisibleSelectors: readonly [".flight-notify-panel-container .notify-panel-dialog", "#J_Flight_Notify_Close_Btn", ".flight-notify-panel-container .notify-button"];
        readonly notifyConfirmTexts: readonly ["我知道了", "知道了"];
    };
    readonly jd: {
        readonly homeUrl: "https://jipiao.m.jd.com/";
        readonly cityPathFragment: "/city";
        readonly citySearchSelector: "input";
        readonly citySearchPlaceholder: "城市/机场/中英文或拼音";
        readonly datePickerTriggerTexts: readonly ["更多 日期", "更多日期"];
        readonly defaultDepartureRef: "e2";
        readonly defaultArrivalRef: "e4";
        readonly defaultSearchRef: "e10";
        readonly searchButtonText: "飞机票查询";
    };
    readonly qunar: {
        readonly listSelector: ".m-airfly-lst";
        readonly pagerSelector: ".m-page";
        readonly pagerNoAttribute: "data-pager-pageno";
        readonly rowSelector: "div.b-airfly";
    };
    readonly tongcheng: {
        readonly listSelector: ".dataListContainer";
    };
};
export declare const WAIT_MS: {
    readonly afterShortInputFocus: 180;
    readonly afterFliggyPopupSelectorClick: 320;
    readonly afterFliggyPopupEscape: 180;
    readonly afterJdCalendarOpen: 2300;
    readonly afterJdCalendarScroll: 450;
    readonly afterJdCityInput: 900;
    readonly afterJdCityPanelClick: 1400;
    readonly afterJdCitySelected: 2200;
    readonly afterJdDateSelected: 8500;
    readonly afterJdSearch: 8500;
    readonly afterQunarPagerClick: 2500;
    readonly ctripHomeLoad: 4500;
    readonly ctripHomeToResultLoad: 7000;
    readonly ctripInitialLoad: 6500;
    readonly ctripRetryLoadFast: 3000;
    readonly ctripRetryLoadSlow: 5000;
    readonly ctripRowPoll: 1500;
    readonly ctripScrollSettle: 1800;
    readonly fliggyHomeLoad: 5000;
    readonly fliggyInitialLoad: 7000;
    readonly fliggyPopupPollFast: 260;
    readonly fliggyPopupPollSlow: 120;
    readonly fliggyRetryLoad: 3000;
    readonly jdHomeLoad: 6000;
    readonly jdCityPanelPoll: 500;
    readonly jdValidationPollFast: 1200;
    readonly jdValidationPollSlow: 2000;
    readonly jdRetryBroadSnapshot: 2500;
    readonly qunarInitialLoad: 7000;
    readonly qunarPagerPoll: 1200;
    readonly qunarRetryLoadFast: 3000;
    readonly qunarRetryLoadSlow: 5000;
    readonly qunarRowPoll: 1500;
    readonly tongchengInitialLoad: 6500;
    readonly tongchengRetryLoadFast: 3000;
    readonly tongchengRetryLoadSlow: 5000;
};
export declare const RETRIES: {
    readonly ctripRowPoll: 4;
    readonly ctripScroll: 6;
    readonly ctripStableScrollRounds: 2;
    readonly fliggyPopupFastPollRounds: 3;
    readonly fliggyPopupDismissPoll: 10;
    readonly jdCalendarScroll: 8;
    readonly jdCityPanelSnapshot: 8;
    readonly jdCityResultFallback: 4;
    readonly jdCityResultRetry: 6;
    readonly jdRouteDateValidation: 14;
    readonly jdValidationFastPollRounds: 3;
    readonly qunarPagerPoll: 4;
    readonly qunarRowPoll: 4;
    readonly qunarRowPollAfterPager: 3;
};
export declare const SCROLL_AMOUNT: {
    readonly ctripLazyLoad: 3200;
    readonly jdCalendar: 1600;
};
export declare const INPUT_ACTION: {
    readonly enterKey: "Enter";
    readonly escapeKey: "Escape";
    readonly touchPointer: "touch";
};
export declare const SNAPSHOT_PRESET: {
    broad: {
        fullPage: true;
        maxChars: number;
        maxRefs: number;
        interactive: false;
        compact: false;
    };
    deepFlightList: {
        fullPage: true;
        maxChars: number;
        maxRefs: number;
        interactive: false;
        compact: false;
        depth: number;
    };
    fliggyPopup: {
        fullPage: true;
        maxChars: number;
    };
    jdCalendar: {
        fullPage: true;
        maxChars: number;
        maxRefs: number;
        interactive: false;
        compact: false;
        depth: number;
    };
    jdCityPanel: {
        fullPage: true;
        maxChars: number;
        maxRefs: number;
    };
    jdCityPanelCompact: {
        fullPage: true;
        maxChars: number;
        maxRefs: number;
    };
    jdHome: {
        fullPage: true;
        maxChars: number;
        maxRefs: number;
    };
    jdHomeWide: {
        fullPage: true;
        maxChars: number;
    };
    jdInitialDatePicker: {
        fullPage: true;
        maxChars: number;
        maxRefs: number;
    };
    jdRouteValidation: {
        fullPage: true;
        maxChars: number;
    };
};
//# sourceMappingURL=siteConfig.d.ts.map