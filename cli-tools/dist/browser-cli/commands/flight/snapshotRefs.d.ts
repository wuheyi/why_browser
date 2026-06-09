export declare function findRefFromSnapshot(snapshotText: string, predicate: (line: string) => boolean): string | null;
export declare function findRefByGenericText(snapshotText: string, matcher: (text: string, line: string) => boolean): string | null;
export interface SnapshotGenericEntry {
    ref: string;
    text: string;
    line: string;
}
export declare function parseSnapshotGenericEntries(snapshotText: string): SnapshotGenericEntry[];
export declare function isLikelyCityName(text: string): boolean;
export declare function pickJdHomeCityFieldRefs(snapshotText: string): {
    departureRef: string | null;
    arrivalRef: string | null;
};
export declare function pickSnapshotTextboxRef(snapshotText: string): string | null;
export declare function pickCityResultRef(snapshotText: string, cityName: string): string | null;
export declare function pickJdDateRef(date: string, snapshotText: string): string | null;
//# sourceMappingURL=snapshotRefs.d.ts.map