"use client";

export default function PaperBagOverlay() {
  return (
    <div id="bagFlight" aria-hidden="true">
      <div className="bag-part back" id="bagBack">
        <span className="bag-handle l" />
        <span className="bag-handle r" />
        <div className="bag-mouth" />
      </div>
      <div className="bag-part front" id="bagFront">
        <div className="bag-body">
          <div className="bag-print">
            <img src="/images/fabriklo-asset-091867.png" alt="" />
            <b>FABRIKLO</b>
            <i>IT&apos;S YOU</i>
          </div>
        </div>
      </div>
      <div className="bag-badge" id="bagBadge">
        0 / BAG
      </div>
    </div>
  );
}
