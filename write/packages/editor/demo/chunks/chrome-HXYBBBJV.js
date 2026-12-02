import {
  appFor,
  bindHostFonts,
  hostOf,
  looksLikeWorkbook
} from "./chunk-B7Q4I2UW.js";
import {
  barKit
} from "./chunk-FDW7CRXT.js";
import "./chunk-AP2ZTVJT.js";
import {
  FontResolver
} from "./chunk-YYO3O35S.js";
import {
  CommandRegistry,
  OFFICE_COLORS,
  closeDialogs,
  closeMenus,
  closePopover,
  colorGrid,
  createCompactBar,
  createRibbon,
  dialogTabs,
  ensureBarStyles,
  extendCompact,
  extendRibbon,
  hideInCompact,
  hideInRibbon,
  isMenuOpen,
  openDialog,
  openMenu,
  promptDialog,
  renderItem,
  ripple,
  showToast,
  symbol,
  toggleMenu
} from "./chunk-AJWW33KP.js";
import {
  pickLabels,
  uiDecimal,
  uiLocale
} from "./chunk-UQLZENDR.js";
import "./chunk-WSFCRVEQ.js";

// ../../../sheet/packages/sheet/src/chrome-icons.ts
var ICONS = {
  pasteValues: '<path d="M727-240H520Q503-240 491.5-251.5Q480-263 480-280Q480-297 491.5-308.5Q503-320 520-320H727L691-356Q680-367 680-383.5Q680-400 692-412Q703-423 720-423Q737-423 748-412L852-308Q864-296 864-280Q864-264 852-252L748-148Q736-136 720-136.5Q704-137 692-149Q681-161 680.5-177Q680-193 692-205ZM200-120Q167-120 143.5-143.5Q120-167 120-200V-760Q120-793 143.5-816.5Q167-840 200-840H367Q378-875 410-897.5Q442-920 480-920Q520-920 551.5-897.5Q583-875 594-840H760Q793-840 816.5-816.5Q840-793 840-760V-560Q840-543 828.5-531.5Q817-520 800-520Q783-520 771.5-531.5Q760-543 760-560V-760Q760-760 760-760Q760-760 760-760H680V-680Q680-663 668.5-651.5Q657-640 640-640H320Q303-640 291.5-651.5Q280-663 280-680V-760H200Q200-760 200-760Q200-760 200-760V-200Q200-200 200-200Q200-200 200-200H360Q377-200 388.5-188.5Q400-177 400-160Q400-143 388.5-131.5Q377-120 360-120ZM480-760Q497-760 508.5-771.5Q520-783 520-800Q520-817 508.5-828.5Q497-840 480-840Q463-840 451.5-828.5Q440-817 440-800Q440-783 451.5-771.5Q463-760 480-760Z"/>',
  // content_paste_go
  zoom100: '<path d="M800-640V-720Q800-720 800-720Q800-720 800-720H720Q703-720 691.5-731.5Q680-743 680-760Q680-777 691.5-788.5Q703-800 720-800H800Q833-800 856.5-776.5Q880-753 880-720V-640Q880-623 868.5-611.5Q857-600 840-600Q823-600 811.5-611.5Q800-623 800-640ZM80-640V-720Q80-753 103.5-776.5Q127-800 160-800H240Q257-800 268.5-788.5Q280-777 280-760Q280-743 268.5-731.5Q257-720 240-720H160Q160-720 160-720Q160-720 160-720V-640Q160-623 148.5-611.5Q137-600 120-600Q103-600 91.5-611.5Q80-623 80-640ZM800-160H720Q703-160 691.5-171.5Q680-183 680-200Q680-217 691.5-228.5Q703-240 720-240H800Q800-240 800-240Q800-240 800-240V-320Q800-337 811.5-348.5Q823-360 840-360Q857-360 868.5-348.5Q880-337 880-320V-240Q880-207 856.5-183.5Q833-160 800-160ZM160-160Q127-160 103.5-183.5Q80-207 80-240V-320Q80-337 91.5-348.5Q103-360 120-360Q137-360 148.5-348.5Q160-337 160-320V-240Q160-240 160-240Q160-240 160-240H240Q257-240 268.5-228.5Q280-217 280-200Q280-183 268.5-171.5Q257-160 240-160ZM240-400V-560Q240-593 263.5-616.5Q287-640 320-640H640Q673-640 696.5-616.5Q720-593 720-560V-400Q720-367 696.5-343.5Q673-320 640-320H320Q287-320 263.5-343.5Q240-367 240-400ZM320-400H640Q640-400 640-400Q640-400 640-400V-560Q640-560 640-560Q640-560 640-560H320Q320-560 320-560Q320-560 320-560V-400Q320-400 320-400Q320-400 320-400ZM320-400Q320-400 320-400Q320-400 320-400V-560Q320-560 320-560Q320-560 320-560Q320-560 320-560Q320-560 320-560V-400Q320-400 320-400Q320-400 320-400Z"/>',
  // fit_screen
  freeze: '<path d="M440-246 337-145Q326-134 309.5-134Q293-134 282-146Q270-157 270-173.5Q270-190 282-202L440-360V-440H360L201-281Q190-270 173.5-270Q157-270 145-282Q134-293 134-309.5Q134-326 145-337L246-440H119Q102-440 91-451.5Q80-463 80-480Q80-497 91.5-508.5Q103-520 120-520H246L145-622Q134-633 134-649.5Q134-666 146-678Q157-689 173.5-689Q190-689 202-678L360-520H440V-600L281-758Q270-769 270-785.5Q270-802 282-814Q293-825 309.5-825Q326-825 337-814L440-714V-840Q440-857 451.5-868.5Q463-880 480-880Q497-880 508.5-868.5Q520-857 520-840V-714L622-814Q633-825 649.5-825Q666-825 678-814Q689-802 689-785.5Q689-769 678-758L520-600V-520H600L758-678Q769-689 785.5-689Q802-689 814-677Q825-666 825-649.5Q825-633 814-622L714-520H840Q857-520 868.5-508.5Q880-497 880-480Q880-463 868.5-451.5Q857-440 840-440H714L814-337Q825-326 825-309.5Q825-293 814-282Q802-270 785.5-270Q769-270 758-282L600-440H520V-360L678-201Q689-190 689-173.5Q689-157 677-145Q666-134 649.5-134Q633-134 622-145L520-246V-119Q520-102 508.5-91Q497-80 480-80Q463-80 451.5-91.5Q440-103 440-120Z"/>',
  // ac_unit
  unfreeze: '<path d="M520-247V-120Q520-103 508.5-91.5Q497-80 480-80Q463-80 451.5-91.5Q440-103 440-120V-246L338-145Q326-134 309.5-134.5Q293-135 282-146Q271-157 271-174Q271-191 282-202L423-344L343-424L202-282Q191-271 174.5-270.5Q158-270 146-282Q135-293 135-310Q135-327 146-338L246-440H120Q103-440 91.5-451.5Q80-463 80-480Q80-497 91.5-508.5Q103-520 120-520H247L59-708Q47-720 47.5-736.5Q48-753 60-765Q72-777 88.5-777Q105-777 117-765L796-85Q808-73 808-57Q808-41 796-29Q784-17 767.5-17Q751-17 739-29ZM600-440H555L440-555V-600L282-758Q271-769 270.5-785.5Q270-802 282-814Q293-825 310-825Q327-825 338-814L440-714V-840Q440-857 451.5-868.5Q463-880 480-880Q497-880 508.5-868.5Q520-857 520-840V-714L622-815Q634-826 650.5-825.5Q667-825 678-814Q689-803 689-786Q689-769 678-758L520-600V-520H600L758-678Q769-689 785.5-689.5Q802-690 814-678Q825-667 825-650Q825-633 814-622L714-520H840Q857-520 868.5-508.5Q880-497 880-480Q880-463 868.5-451.5Q857-440 840-440H714L815-338Q821-332 823.5-324.5Q826-317 826-309.5Q826-302 823-295Q820-288 814-282Q803-271 786-271Q769-271 758-282Z"/>',
  // mode_cool_off
  tab: '<path d="M160-240H800Q800-240 800-240Q800-240 800-240V-560H560Q543-560 531.5-571.5Q520-583 520-600V-720H160Q160-720 160-720Q160-720 160-720V-240Q160-240 160-240Q160-240 160-240ZM160-160Q127-160 103.5-183.5Q80-207 80-240V-720Q80-753 103.5-776.5Q127-800 160-800H800Q833-800 856.5-776.5Q880-753 880-720V-240Q880-207 856.5-183.5Q833-160 800-160ZM160-240Q160-240 160-240Q160-240 160-240V-720Q160-720 160-720Q160-720 160-720Q160-720 160-720Q160-720 160-720V-240Q160-240 160-240Q160-240 160-240Z"/>',
  // tab
  addSheet: '<path d="M440-440H240Q223-440 211.5-451.5Q200-463 200-480Q200-497 211.5-508.5Q223-520 240-520H440V-720Q440-737 451.5-748.5Q463-760 480-760Q497-760 508.5-748.5Q520-737 520-720V-520H720Q737-520 748.5-508.5Q760-497 760-480Q760-463 748.5-451.5Q737-440 720-440H520V-240Q520-223 508.5-211.5Q497-200 480-200Q463-200 451.5-211.5Q440-223 440-240Z"/>',
  // add
  fx: '<path d="M221-120Q176-120 148-144Q120-168 120-208Q120-240 137-259.5Q154-279 180-279Q205-279 222.5-262Q240-245 240-221Q240-216 239.5-212Q239-208 238-203Q238-203 238-203Q238-203 238-203Q243-204 246.5-208.5Q250-213 252-221L314-560H240Q223-560 211.5-571.5Q200-583 200-600Q200-617 211.5-628.5Q223-640 240-640H329L350-754Q357-792 387.5-816Q418-840 460-840Q504-840 532-814Q560-788 560-749Q560-719 543-699.5Q526-680 500-680Q475-680 457.5-697Q440-714 440-739Q440-744 440.5-748Q441-752 442-757Q442-757 442-757Q442-757 442-757Q436-755 433-751Q430-747 428-739L411-640H560Q577-640 588.5-628.5Q600-617 600-600Q600-585 590.5-574Q581-563 567-561L620-501L673-561Q659-563 649.5-574Q640-585 640-600Q640-617 651.5-628.5Q663-640 680-640H800Q817-640 828.5-628.5Q840-617 840-600Q840-583 828.5-571.5Q817-560 800-560H778L673-440L778-320H800Q817-320 828.5-308.5Q840-297 840-280Q840-263 828.5-251.5Q817-240 800-240H680Q663-240 651.5-251.5Q640-263 640-280Q640-295 649.5-306Q659-317 673-319L620-380L567-319Q581-317 590.5-306Q600-295 600-280Q600-263 588.5-251.5Q577-240 560-240H440Q423-240 411.5-251.5Q400-263 400-280Q400-297 411.5-308.5Q423-320 440-320H462L567-440L462-560H396L332-216Q324-171 295-145.5Q266-120 221-120Z"/>',
  // function
  calculate: '<path d="M320-320V-270Q320-257 328.5-248.5Q337-240 350-240Q363-240 371.5-248.5Q380-257 380-270V-320H430Q443-320 451.5-328.5Q460-337 460-350Q460-363 451.5-371.5Q443-380 430-380H380V-430Q380-443 371.5-451.5Q363-460 350-460Q337-460 328.5-451.5Q320-443 320-430V-380H270Q257-380 248.5-371.5Q240-363 240-350Q240-337 248.5-328.5Q257-320 270-320ZM550-270H690Q703-270 711.5-278.5Q720-287 720-300Q720-313 711.5-321.5Q703-330 690-330H550Q537-330 528.5-321.5Q520-313 520-300Q520-287 528.5-278.5Q537-270 550-270ZM550-370H690Q703-370 711.5-378.5Q720-387 720-400Q720-413 711.5-421.5Q703-430 690-430H550Q537-430 528.5-421.5Q520-413 520-400Q520-387 528.5-378.5Q537-370 550-370ZM280-592H420Q433-592 441.5-600.5Q450-609 450-622Q450-635 441.5-643.5Q433-652 420-652H280Q267-652 258.5-643.5Q250-635 250-622Q250-609 258.5-600.5Q267-592 280-592ZM200-120Q167-120 143.5-143.5Q120-167 120-200V-760Q120-793 143.5-816.5Q167-840 200-840H760Q793-840 816.5-816.5Q840-793 840-760V-200Q840-167 816.5-143.5Q793-120 760-120ZM200-200H760Q760-200 760-200Q760-200 760-200V-760Q760-760 760-760Q760-760 760-760H200Q200-760 200-760Q200-760 200-760V-200Q200-200 200-200Q200-200 200-200ZM200-760Q200-760 200-760Q200-760 200-760V-200Q200-200 200-200Q200-200 200-200Q200-200 200-200Q200-200 200-200V-760Q200-760 200-760Q200-760 200-760ZM620-578 655-543Q664-534 676-534Q688-534 697-543Q705-551 705.5-563.5Q706-576 698-585L662-622L697-657Q706-666 706-678Q706-690 697-699Q688-708 676-708Q664-708 655-699L620-664L585-699Q576-708 564-708Q552-708 543-699Q534-690 534-678Q534-666 543-657L578-622L542-585Q534-576 534-564Q534-552 543-543Q552-534 564-534Q576-534 585-543Z"/>',
  // calculate
  unmerge: '<path d="M240-664V-600Q240-583 228.5-571.5Q217-560 200-560Q183-560 171.5-571.5Q160-583 160-600V-760Q160-777 171.5-788.5Q183-800 200-800H360Q377-800 388.5-788.5Q400-777 400-760Q400-743 388.5-731.5Q377-720 360-720H296L497-519Q508-508 514-493.5Q520-479 520-463V-200Q520-183 508.5-171.5Q497-160 480-160Q463-160 451.5-171.5Q440-183 440-200V-464Q440-464 440-464Q440-464 440-464ZM720-664 622-565Q610-553 593.5-553Q577-553 565-565Q553-577 553-594Q553-611 565-623L664-720H600Q583-720 571.5-731.5Q560-743 560-760Q560-777 571.5-788.5Q583-800 600-800H760Q777-800 788.5-788.5Q800-777 800-760V-600Q800-583 788.5-571.5Q777-560 760-560Q743-560 731.5-571.5Q720-583 720-600Z"/>',
  // call_split
  general: '<path d="M240-200Q223-200 211.5-211.5Q200-223 200-240Q200-257 211.5-268.5Q223-280 240-280H720Q737-280 748.5-268.5Q760-257 760-240Q760-223 748.5-211.5Q737-200 720-200ZM294-408 431-776Q435-787 444.5-793.5Q454-800 466-800H494Q506-800 515.5-793.5Q525-787 529-776L666-407Q672-390 662-375Q652-360 634-360Q623-360 613.5-366.5Q604-373 600-384L570-472H392L360-383Q356-372 347-366Q338-360 327-360Q308-360 297.5-375.5Q287-391 294-408ZM414-536H546L482-718H478Z"/>',
  // text_format
  currency: '<path d="M481-120Q464-120 452.5-131.5Q441-143 441-160V-206Q396-216 362-241Q328-266 307-311Q300-325 306.5-340.5Q313-356 330-363Q344-369 359-362.5Q374-356 382-341Q399-311 425-295.5Q451-280 489-280Q530-280 558.5-298.5Q587-317 587-356Q587-391 565-411.5Q543-432 463-458Q377-485 345-522.5Q313-560 313-614Q313-679 355-715Q397-751 441-756V-800Q441-817 452.5-828.5Q464-840 481-840Q498-840 509.5-828.5Q521-817 521-800V-756Q559-750 587-731.5Q615-713 633-686Q642-673 636.5-657Q631-641 614-634Q600-628 585-633.5Q570-639 557-653Q544-667 526.5-674.5Q509-682 483-682Q439-682 416-662.5Q393-643 393-614Q393-581 423-562Q453-543 527-522Q596-502 631.5-458.5Q667-415 667-358Q667-287 625-250Q583-213 521-204V-160Q521-143 509.5-131.5Q498-120 481-120Z"/>',
  // attach_money
  accounting: '<path d="M560-440Q510-440 475-475Q440-510 440-560Q440-610 475-645Q510-680 560-680Q610-680 645-645Q680-610 680-560Q680-510 645-475Q610-440 560-440ZM280-320Q247-320 223.5-343.5Q200-367 200-400V-720Q200-753 223.5-776.5Q247-800 280-800H840Q873-800 896.5-776.5Q920-753 920-720V-400Q920-367 896.5-343.5Q873-320 840-320ZM360-400H760Q760-433 783.5-456.5Q807-480 840-480V-640Q807-640 783.5-663.5Q760-687 760-720H360Q360-687 336.5-663.5Q313-640 280-640V-480Q313-480 336.5-456.5Q360-433 360-400ZM760-160H120Q87-160 63.5-183.5Q40-207 40-240V-640Q40-657 51.5-668.5Q63-680 80-680Q97-680 108.5-668.5Q120-657 120-640V-240Q120-240 120-240Q120-240 120-240H760Q777-240 788.5-228.5Q800-217 800-200Q800-183 788.5-171.5Q777-160 760-160ZM280-400Q280-400 280-400Q280-400 280-400V-720Q280-720 280-720Q280-720 280-720Q280-720 280-720Q280-720 280-720V-400Q280-400 280-400Q280-400 280-400Z"/>',
  // payments
  longDate: '<path d="M580-240Q538-240 509-269Q480-298 480-340Q480-382 509-411Q538-440 580-440Q622-440 651-411Q680-382 680-340Q680-298 651-269Q622-240 580-240ZM200-80Q167-80 143.5-103.5Q120-127 120-160V-720Q120-753 143.5-776.5Q167-800 200-800H240V-840Q240-857 251.5-868.5Q263-880 280-880Q297-880 308.5-868.5Q320-857 320-840V-800H640V-840Q640-857 651.5-868.5Q663-880 680-880Q697-880 708.5-868.5Q720-857 720-840V-800H760Q793-800 816.5-776.5Q840-753 840-720V-160Q840-127 816.5-103.5Q793-80 760-80ZM200-160H760Q760-160 760-160Q760-160 760-160V-560H200V-160Q200-160 200-160Q200-160 200-160ZM200-640H760V-720Q760-720 760-720Q760-720 760-720H200Q200-720 200-720Q200-720 200-720ZM200-640V-720Q200-720 200-720Q200-720 200-720Q200-720 200-720Q200-720 200-720V-640Z"/>',
  // event
  time: '<path d="M520-496V-640Q520-657 508.5-668.5Q497-680 480-680Q463-680 451.5-668.5Q440-657 440-640V-481Q440-473 443-465.5Q446-458 452-452L584-320Q595-309 612-309Q629-309 640-320Q651-331 651-348Q651-365 640-376ZM480-80Q397-80 324-111.5Q251-143 197-197Q143-251 111.5-324Q80-397 80-480Q80-563 111.5-636Q143-709 197-763Q251-817 324-848.5Q397-880 480-880Q563-880 636-848.5Q709-817 763-763Q817-709 848.5-636Q880-563 880-480Q880-397 848.5-324Q817-251 763-197Q709-143 636-111.5Q563-80 480-80ZM480-480Q480-480 480-480Q480-480 480-480Q480-480 480-480Q480-480 480-480Q480-480 480-480Q480-480 480-480Q480-480 480-480Q480-480 480-480ZM480-160Q613-160 706.5-253.5Q800-347 800-480Q800-613 706.5-706.5Q613-800 480-800Q347-800 253.5-706.5Q160-613 160-480Q160-347 253.5-253.5Q347-160 480-160Z"/>',
  // schedule
  percent: '<path d="M300-520Q242-520 201-561Q160-602 160-660Q160-718 201-759Q242-800 300-800Q358-800 399-759Q440-718 440-660Q440-602 399-561Q358-520 300-520ZM300-600Q325-600 342.5-617.5Q360-635 360-660Q360-685 342.5-702.5Q325-720 300-720Q275-720 257.5-702.5Q240-685 240-660Q240-635 257.5-617.5Q275-600 300-600ZM660-160Q602-160 561-201Q520-242 520-300Q520-358 561-399Q602-440 660-440Q718-440 759-399Q800-358 800-300Q800-242 759-201Q718-160 660-160ZM720-300Q720-325 702.5-342.5Q685-360 660-360Q635-360 617.5-342.5Q600-325 600-300Q600-275 617.5-257.5Q635-240 660-240Q685-240 702.5-257.5Q720-275 720-300ZM188-244 716-772Q727-783 744-783Q761-783 772-772Q783-761 783-744Q783-727 772-716L244-188Q233-177 216-177Q199-177 188-188Q177-199 177-216Q177-233 188-244Z"/>',
  // percent
  fraction: '<path d="M520-520H798Q783-630 706.5-706.5Q630-783 520-798ZM440-162V-798Q319-783 239.5-692.5Q160-602 160-480Q160-358 239.5-267.5Q319-177 440-162ZM520-162Q630-176 707-253Q784-330 798-440H520ZM480-480Q480-480 480-480Q480-480 480-480Q480-480 480-480Q480-480 480-480Q480-480 480-480Q480-480 480-480Q480-480 480-480Q480-480 480-480Q480-480 480-480Q480-480 480-480Q480-480 480-480Q480-480 480-480Q480-480 480-480Q480-480 480-480Q480-480 480-480Q480-480 480-480ZM480-80Q397-80 324-111.5Q251-143 197-197Q143-251 111.5-324Q80-397 80-480Q80-563 111.5-636Q143-709 197-763Q251-817 324-848.5Q397-880 480-880Q563-880 635.5-848.5Q708-817 762.5-762.5Q817-708 848.5-635.5Q880-563 880-480Q880-398 848.5-325Q817-252 763-197.5Q709-143 636-111.5Q563-80 480-80Z"/>',
  // pie_chart
  scientific: '<path d="M800-600Q783-600 771.5-611.5Q760-623 760-640V-680Q760-697 771.5-708.5Q783-720 800-720H880V-760H780Q772-760 766-766Q760-772 760-780Q760-788 766-794Q772-800 780-800H880Q897-800 908.5-788.5Q920-777 920-760V-720Q920-703 908.5-691.5Q897-680 880-680H800V-640H900Q908-640 914-634Q920-628 920-620Q920-612 914-606Q908-600 900-600ZM317-160Q290-160 277.5-183Q265-206 279-229L420-451L292-652Q278-674 290.5-697Q303-720 329-720Q341-720 351-714.5Q361-709 367-699L478-520H482L592-699Q598-709 608.5-714.5Q619-720 630-720Q657-720 669-697Q681-674 667-651L539-451L681-229Q695-206 682-183Q669-160 643-160Q631-160 621-165.5Q611-171 605-181L482-377H478L355-181Q349-171 338.5-165.5Q328-160 317-160Z"/>',
  // superscript
  comma: '<path d="M360-320 327-189Q324-176 314-168Q304-160 290-160Q271-160 259-175Q247-190 252-208L280-320H171Q151-320 139-335.5Q127-351 132-370Q135-384 146-392Q157-400 171-400H300L340-560H231Q211-560 199-575.5Q187-591 192-610Q195-624 206-632Q217-640 231-640H360L393-771Q396-784 406-792Q416-800 430-800Q449-800 461-785Q473-770 468-752L440-640H600L633-771Q636-784 646-792Q656-800 670-800Q689-800 701-785Q713-770 708-752L680-640H789Q809-640 821-624.5Q833-609 828-590Q825-576 814-568Q803-560 789-560H660L620-400H729Q749-400 761-384.5Q773-369 768-350Q765-336 754-328Q743-320 729-320H600L567-189Q564-176 554-168Q544-160 530-160Q511-160 499-175Q487-190 492-208L520-320ZM380-400H540L580-560H420Z"/>',
  // tag
  decimalInc: '<path d="M727-200H520Q503-200 491.5-211.5Q480-223 480-240Q480-257 491.5-268.5Q503-280 520-280H727L692-315Q681-327 680.5-343.5Q680-360 692-372Q704-384 720-384Q736-384 748-372L852-268Q864-256 864-240Q864-224 852-212L748-108Q736-96 720-96Q704-96 692-108Q680-120 680.5-136.5Q681-153 692-165ZM160-440H120Q103-440 91.5-451.5Q80-463 80-480V-520Q80-537 91.5-548.5Q103-560 120-560H160Q177-560 188.5-548.5Q200-537 200-520V-480Q200-463 188.5-451.5Q177-440 160-440ZM240-580V-740Q240-798 281-839Q322-880 380-880Q438-880 479-839Q520-798 520-740V-580Q520-522 479-481Q438-440 380-440Q322-440 281-481Q240-522 240-580ZM600-580V-740Q600-798 641-839Q682-880 740-880Q798-880 839-839Q880-798 880-740V-580Q880-522 839-481Q798-440 740-440Q682-440 641-481Q600-522 600-580ZM440-580V-740Q440-765 422.5-782.5Q405-800 380-800Q355-800 337.5-782.5Q320-765 320-740V-580Q320-555 337.5-537.5Q355-520 380-520Q405-520 422.5-537.5Q440-555 440-580ZM800-580V-740Q800-765 782.5-782.5Q765-800 740-800Q715-800 697.5-782.5Q680-765 680-740V-580Q680-555 697.5-537.5Q715-520 740-520Q765-520 782.5-537.5Q800-555 800-580Z"/>',
  // decimal_increase
  decimalDec: '<path d="M621-200 656-165Q667-153 667.5-136.5Q668-120 656-108Q644-96 627.5-96Q611-96 599-108L496-212Q484-224 484-240Q484-256 496-268L599-372Q611-384 627.5-384Q644-384 656-372Q668-360 667.5-343.5Q667-327 656-315L621-280H827Q844-280 855.5-268.5Q867-257 867-240Q867-223 855.5-211.5Q844-200 827-200ZM160-440H120Q103-440 91.5-451.5Q80-463 80-480V-520Q80-537 91.5-548.5Q103-560 120-560H160Q177-560 188.5-548.5Q200-537 200-520V-480Q200-463 188.5-451.5Q177-440 160-440ZM240-580V-740Q240-798 281-839Q322-880 380-880Q438-880 479-839Q520-798 520-740V-580Q520-522 479-481Q438-440 380-440Q322-440 281-481Q240-522 240-580ZM440-580V-740Q440-765 422.5-782.5Q405-800 380-800Q355-800 337.5-782.5Q320-765 320-740V-580Q320-555 337.5-537.5Q355-520 380-520Q405-520 422.5-537.5Q440-555 440-580Z"/>',
  // decimal_decrease
  arrowDown: '<path d="M440-313V-760Q440-777 451.5-788.5Q463-800 480-800Q497-800 508.5-788.5Q520-777 520-760V-313L716-509Q728-521 744-520.5Q760-520 772-508Q783-496 783.5-480Q784-464 772-452L508-188Q502-182 495-179.5Q488-177 480-177Q472-177 465-179.5Q458-182 452-188L188-452Q177-463 177-479.5Q177-496 188-508Q200-520 216.5-520Q233-520 245-508Z"/>',
  // arrow_downward
  check: '<path d="M382-354 721-693Q733-705 749-705Q765-705 777-693Q789-681 789-664.5Q789-648 777-636L410-268Q398-256 382-256Q366-256 354-268L182-440Q170-452 170.5-468.5Q171-485 183-497Q195-509 211.5-509Q228-509 240-497Z"/>',
  // check
  close: '<path d="M480-424 284-228Q273-217 256-217Q239-217 228-228Q217-239 217-256Q217-273 228-284L424-480L228-676Q217-687 217-704Q217-721 228-732Q239-743 256-743Q273-743 284-732L480-536L676-732Q687-743 704-743Q721-743 732-732Q743-721 743-704Q743-687 732-676L536-480L732-284Q743-273 743-256Q743-239 732-228Q721-217 704-217Q687-217 676-228Z"/>',
  // close
  fontColor: '<path d="M120 0Q103 0 91.5-11.5Q80-23 80-40V-120Q80-137 91.5-148.5Q103-160 120-160H840Q857-160 868.5-148.5Q880-137 880-120V-40Q880-23 868.5-11.5Q857 0 840 0ZM285-280Q262-280 248.5-299.5Q235-319 243-341L419-810Q424-824 436-832Q448-840 462-840H498Q513-840 524.5-832Q536-824 541-810L718-340Q726-318 712.5-299Q699-280 676-280Q662-280 650-288Q638-296 633-310L594-424H368L327-309Q322-295 310.5-287.5Q299-280 285-280ZM396-504H564L482-736H478Z"/>',
  // format_color_text
  fillColor: '<path d="M332-932 647-617Q670-594 670-560Q670-526 647-503L457-313Q434-290 400-290Q366-290 343-313L153-503Q130-526 130-560Q130-594 153-617L343-808L275-876Q263-888 263.5-904Q264-920 276-932Q288-943 304-943.5Q320-944 332-932ZM400-751 209-560Q209-560 209-560Q209-560 209-560H591Q591-560 591-560Q591-560 591-560ZM680-360Q680-381 692.5-405Q705-429 720-450Q729-462 739-475Q749-488 760-500Q771-488 781-475Q791-462 800-450Q815-429 827.5-405Q840-381 840-360Q840-327 816.5-303.5Q793-280 760-280Q727-280 703.5-303.5Q680-327 680-360ZM160 0Q127 0 103.5-23.5Q80-47 80-80Q80-113 103.5-136.5Q127-160 160-160H800Q833-160 856.5-136.5Q880-113 880-80Q880-47 856.5-23.5Q833 0 800 0Z"/>'
  // format_color_fill
};

// ../../../sheet/packages/sheet/src/chrome-commands.ts
var ZOOMS = [25, 50, 75, 100, 125, 150, 200, 300];
var L = (en, pt, es) => ({ en, pt, es });
function registerSheetCommands(reg, el, app, ctl) {
  const has = (m) => () => typeof el[m] === "function";
  const loaded2 = () => el.getSheetNames().length > 0;
  const fmt = () => el.getCellFormat();
  const cmd = (c) => {
    reg.add(c);
  };
  const font = (id, label, icon, shortcut, key) => cmd({
    id,
    label,
    icon,
    ...shortcut ? { shortcut } : {},
    supports: has("setFont"),
    isEnabled: loaded2,
    isChecked: () => loaded2() && fmt()[key],
    run: () => el.setFont({ [key]: !fmt()[key] })
  });
  const numFmt = (kind, label, icon, shortcut) => cmd({
    id: `numfmt:${kind}`,
    label,
    ...icon ? { icon } : {},
    ...shortcut ? { shortcut } : {},
    supports: has("setNumberFormat"),
    isEnabled: loaded2,
    run: () => el.setNumberFormat(kind)
  });
  cmd({ id: "new", label: L("New", "Novo", "Nuevo"), icon: "note_add", supports: has("newWorkbook"), run: () => app.newWorkbook() });
  cmd({ id: "open", label: L("Open\u2026", "Abrir\u2026", "Abrir\u2026"), icon: "folder_open", shortcut: "Ctrl+O", run: () => app.open() });
  cmd({ id: "save", label: L("Save", "Salvar", "Guardar"), icon: "save", shortcut: "Ctrl+S", isEnabled: loaded2, run: () => app.save(false) });
  cmd({ id: "saveAs", label: L("Save as\u2026", "Salvar como\u2026", "Guardar como\u2026"), icon: "save_as", shortcut: "F12", isEnabled: loaded2, run: () => app.save(true) });
  for (const [k, en, pt, es, icon] of [
    ["pdf", "PDF document (.pdf)", "Documento PDF (.pdf)", "Documento PDF (.pdf)", "picture_as_pdf"],
    ["ods", "OpenDocument Spreadsheet (.ods)", "Planilha OpenDocument (.ods)", "Hoja de c\xE1lculo de OpenDocument (.ods)", "table_view"],
    ["csv", "CSV, active sheet (.csv)", "CSV, planilha ativa (.csv)", "CSV, hoja activa (.csv)", "description"],
    ["tsv", "Tab-separated, active sheet (.tsv)", "Separado por tabula\xE7\xE3o, planilha ativa (.tsv)", "Delimitado por tabulaciones, hoja activa (.tsv)", "description"],
    ["html", "Web page (.html)", "P\xE1gina da Web (.html)", "P\xE1gina web (.html)", "html"],
    ["md", "Markdown (.md)", "Markdown (.md)", "Markdown (.md)", "markdown"],
    ["xml", "XML Spreadsheet 2003 (.xml)", "Planilha XML 2003 (.xml)", "Hoja de c\xE1lculo XML 2003 (.xml)", "data_object"]
  ]) cmd({ id: `export:${k}`, label: L(en, pt, es), icon, isEnabled: loaded2, run: () => app.export(k) });
  cmd({ id: "print", label: L("Print\u2026", "Imprimir\u2026", "Imprimir\u2026"), icon: "print", shortcut: "Ctrl+P", isEnabled: loaded2, run: () => app.print() });
  cmd({ id: "properties", label: L("Properties", "Propriedades", "Propiedades"), icon: "info", isEnabled: loaded2, run: () => ctl.properties() });
  cmd({ id: "undo", label: L("Undo", "Desfazer", "Deshacer"), icon: "undo", shortcut: "Ctrl+Z", supports: has("undo"), isEnabled: () => el.canUndo(), run: () => el.undo() });
  cmd({ id: "redo", label: L("Redo", "Refazer", "Rehacer"), icon: "redo", shortcut: "Ctrl+Y", supports: has("redo"), isEnabled: () => el.canRedo(), run: () => el.redo() });
  cmd({ id: "cut", label: L("Cut", "Recortar", "Cortar"), icon: "content_cut", shortcut: "Ctrl+X", supports: has("cut"), isEnabled: loaded2, run: () => ctl.copy(true) });
  cmd({ id: "copy", label: L("Copy", "Copiar", "Copiar"), icon: "content_copy", shortcut: "Ctrl+C", supports: has("copy"), isEnabled: loaded2, run: () => ctl.copy(false) });
  cmd({ id: "paste", label: L("Paste", "Colar", "Pegar"), icon: "content_paste", shortcut: "Ctrl+V", supports: has("paste"), isEnabled: loaded2, run: () => ctl.paste(false) });
  cmd({ id: "paste:values", label: L("Paste values", "Colar valores", "Pegar valores"), icon: ICONS.pasteValues, supports: has("paste"), isEnabled: () => loaded2() && el.hasClipboard, run: () => ctl.paste(true) });
  cmd({ id: "fill:down", label: L("Fill down", "Preencher abaixo", "Rellenar hacia abajo"), icon: ICONS.arrowDown, shortcut: "Ctrl+D", supports: has("fill"), isEnabled: loaded2, run: () => el.fill("down") });
  cmd({ id: "fill:right", label: L("Fill right", "Preencher \xE0 direita", "Rellenar hacia la derecha"), icon: "arrow_forward", shortcut: "Ctrl+R", supports: has("fill"), isEnabled: loaded2, run: () => el.fill("right") });
  cmd({ id: "clear:all", label: L("Clear all", "Limpar tudo", "Borrar todo"), icon: "delete_sweep", supports: has("clear"), isEnabled: loaded2, run: () => el.clear("all") });
  cmd({ id: "clear:formats", label: L("Clear formats", "Limpar formatos", "Borrar formatos"), icon: "format_clear", supports: has("clear"), isEnabled: loaded2, run: () => el.clear("formats") });
  cmd({ id: "clear:contents", label: L("Clear contents", "Limpar conte\xFAdo", "Borrar contenido"), icon: "ink_eraser", shortcut: "Delete", supports: has("clear"), isEnabled: loaded2, run: () => el.clear("contents") });
  cmd({ id: "find", label: L("Find\u2026", "Localizar\u2026", "Buscar\u2026"), icon: "search", shortcut: "Ctrl+F", supports: has("find"), isEnabled: loaded2, run: () => ctl.find(false) });
  cmd({ id: "replace", label: L("Replace\u2026", "Substituir\u2026", "Reemplazar\u2026"), icon: "find_replace", shortcut: "Ctrl+H", supports: has("replaceAll"), isEnabled: loaded2, run: () => ctl.find(true) });
  cmd({ id: "goto", label: L("Go to\u2026", "Ir para\u2026", "Ir a\u2026"), icon: "arrow_outward", shortcut: "Ctrl+G", supports: has("selectRange"), isEnabled: loaded2, run: () => ctl.goTo() });
  cmd({ id: "selectAll", label: L("Select all", "Selecionar tudo", "Seleccionar todo"), icon: "select_all", shortcut: "Ctrl+A", supports: has("selectAll"), isEnabled: loaded2, run: () => el.selectAll() });
  cmd({ id: "zoomin", label: L("Zoom in", "Ampliar", "Acercar"), icon: "zoom_in", isEnabled: () => loaded2() && el.getZoom() < 3, run: () => el.setZoom(nextZoom(el.getZoom(), 1)) });
  cmd({ id: "zoomout", label: L("Zoom out", "Reduzir", "Alejar"), icon: "zoom_out", isEnabled: () => loaded2() && el.getZoom() > 0.4, run: () => el.setZoom(nextZoom(el.getZoom(), -1)) });
  cmd({ id: "zoom100", label: L("100%", "100%", "100%"), icon: ICONS.zoom100, isEnabled: loaded2, run: () => el.setZoom(1) });
  const frozen = () => el.frozenPanes;
  cmd({ id: "freeze:panes", label: L("Freeze panes", "Congelar pain\xE9is", "Inmovilizar paneles"), icon: ICONS.freeze, supports: has("freezePanes"), isEnabled: loaded2, run: () => el.freezePanes() });
  cmd({ id: "freeze:topRow", label: L("Freeze top row", "Congelar linha superior", "Inmovilizar fila superior"), icon: "table_rows", supports: has("freezePanes"), isEnabled: loaded2, isChecked: () => frozen().rows === 1 && frozen().cols === 0, run: () => el.freezePanes(0, 1) });
  cmd({ id: "freeze:firstCol", label: L("Freeze first column", "Congelar primeira coluna", "Inmovilizar primera columna"), icon: "view_column", supports: has("freezePanes"), isEnabled: loaded2, isChecked: () => frozen().cols === 1 && frozen().rows === 0, run: () => el.freezePanes(1, 0) });
  cmd({ id: "freeze:off", label: L("Unfreeze panes", "Descongelar pain\xE9is", "Movilizar paneles"), icon: ICONS.unfreeze, supports: has("freezePanes"), isEnabled: () => loaded2() && (frozen().cols > 0 || frozen().rows > 0), run: () => el.freezePanes(0, 0) });
  cmd({ id: "view:gridlines", label: L("Gridlines", "Linhas de grade", "L\xEDneas de cuadr\xEDcula"), icon: "grid_on", isEnabled: loaded2, isChecked: () => el.showGridlines, run: () => {
    el.showGridlines = !el.showGridlines;
  } });
  cmd({ id: "view:formulaBar", label: L("Formula bar", "Barra de f\xF3rmulas", "Barra de f\xF3rmulas"), icon: "functions", isChecked: () => ctl.formulaBarOn(), run: () => ctl.toggleFormulaBar() });
  cmd({ id: "view:sheetTabs", label: L("Sheet tabs", "Guias de planilha", "Pesta\xF1as de hoja"), icon: ICONS.tab, isChecked: () => ctl.sheetTabsOn(), run: () => ctl.toggleSheetTabs() });
  cmd({ id: "statusbar", label: L("Status bar", "Barra de status", "Barra de estado"), icon: "call_to_action", isChecked: () => el.bottombar, run: () => {
    el.bottombar = !el.bottombar;
  } });
  cmd({ id: "toolbar:compact", label: L("Simplified toolbar", "Barra simplificada", "Barra de herramientas simplificada"), icon: "toolbar", isChecked: () => ctl.toolbarMode() === "compact", run: () => ctl.setToolbarMode("compact") });
  cmd({ id: "toolbar:ribbon", label: L("Ribbon", "Faixa de op\xE7\xF5es", "Cinta de opciones"), icon: "view_agenda", isChecked: () => ctl.toolbarMode() === "ribbon", run: () => ctl.setToolbarMode("ribbon") });
  cmd({ id: "sheet:prev", label: L("Previous sheet", "Planilha anterior", "Hoja anterior"), icon: "navigate_before", shortcut: "Ctrl+PageUp", isEnabled: () => el.getSheetNames().length > 1, run: () => {
    const n = el.getSheetNames().length;
    el.selectSheet((el.activeSheet + n - 1) % n);
  } });
  cmd({ id: "sheet:next", label: L("Next sheet", "Pr\xF3xima planilha", "Hoja siguiente"), icon: "navigate_next", shortcut: "Ctrl+PageDown", isEnabled: () => el.getSheetNames().length > 1, run: () => {
    const n = el.getSheetNames().length;
    el.selectSheet((el.activeSheet + 1) % n);
  } });
  cmd({ id: "sheet:insert", label: L("Insert sheet", "Inserir planilha", "Insertar hoja"), icon: ICONS.addSheet, shortcut: "Shift+F11", supports: has("addSheet"), isEnabled: loaded2, run: () => ctl.insertSheet() });
  cmd({ id: "function", label: L("Insert function\u2026", "Inserir fun\xE7\xE3o\u2026", "Insertar funci\xF3n\u2026"), icon: ICONS.fx, shortcut: "Shift+F3", supports: has("insertFunction"), isEnabled: loaded2, run: () => ctl.insertFunction() });
  for (const [fn, en, pt, es] of [["SUM", "Sum", "Soma", "Suma"], ["AVERAGE", "Average", "M\xE9dia", "Promedio"], ["COUNT", "Count numbers", "Contar n\xFAmeros", "Contar n\xFAmeros"], ["MAX", "Max", "M\xE1x", "M\xE1x."], ["MIN", "Min", "M\xEDn", "M\xEDn."]]) {
    cmd({ id: `autosum:${fn.toLowerCase()}`, label: L(en, pt, es), icon: fn === "SUM" ? "functions" : void 0, ...fn === "SUM" ? { shortcut: "Alt+=" } : {}, supports: has("autoSum"), isEnabled: loaded2, run: () => el.autoSum(fn) });
  }
  cmd({ id: "autosum", label: L("AutoSum", "AutoSoma", "Autosuma"), icon: "functions", supports: has("autoSum"), isEnabled: loaded2, run: () => el.autoSum("SUM") });
  cmd({ id: "calc:now", label: L("Calculate now", "Calcular agora", "Calcular ahora"), icon: ICONS.calculate, shortcut: "F9", supports: has("recalculate"), isEnabled: loaded2, run: () => el.recalculate() });
  font("bold", L("Bold", "Negrito", "Negrita"), "format_bold", "Ctrl+B", "bold");
  font("italic", L("Italic", "It\xE1lico", "Cursiva"), "format_italic", "Ctrl+I", "italic");
  font("underline", L("Underline", "Sublinhado", "Subrayado"), "format_underlined", "Ctrl+U", "underline");
  font("strike", L("Strikethrough", "Tachado", "Tachado"), "format_strikethrough", "Ctrl+5", "strike");
  cmd({ id: "fontColor", label: L("Font color", "Cor da fonte", "Color de fuente"), icon: "format_color_text", supports: has("setFont"), isEnabled: loaded2, color: () => app.lastFontColor, run: () => el.setFont({ color: app.lastFontColor }) });
  cmd({ id: "fillColor", label: L("Fill color", "Cor de preenchimento", "Color de relleno"), icon: "format_color_fill", supports: has("setFormat"), isEnabled: loaded2, color: () => app.lastFill, run: () => el.setFormat({ fill: app.lastFill }) });
  cmd({ id: "grow", label: L("Increase font size", "Aumentar tamanho da fonte", "Aumentar tama\xF1o de fuente"), icon: "text_increase", supports: has("setFont"), isEnabled: loaded2, run: () => el.setFont({ size: stepSize(fmt().fontSize, 1) }) });
  cmd({ id: "shrink", label: L("Decrease font size", "Diminuir tamanho da fonte", "Disminuir tama\xF1o de fuente"), icon: "text_decrease", supports: has("setFont"), isEnabled: loaded2, run: () => el.setFont({ size: stepSize(fmt().fontSize, -1) }) });
  const align = (id, label, icon, key, value) => cmd({
    id,
    label,
    icon,
    supports: has("setAlignment"),
    isEnabled: loaded2,
    isChecked: () => loaded2() && (fmt()[key] ?? (key === "vertical" ? "bottom" : "general")) === value,
    run: () => el.setAlignment({ [key]: fmt()[key] === value && value !== "general" && value !== "bottom" ? null : value })
  });
  align("align:left", L("Align left", "Alinhar \xE0 esquerda", "Alinear a la izquierda"), "format_align_left", "horizontal", "left");
  align("align:center", L("Center", "Centralizar", "Centrar"), "format_align_center", "horizontal", "center");
  align("align:right", L("Align right", "Alinhar \xE0 direita", "Alinear a la derecha"), "format_align_right", "horizontal", "right");
  align("valign:top", L("Top align", "Alinhar em cima", "Alinear en la parte superior"), "vertical_align_top", "vertical", "top");
  align("valign:center", L("Middle align", "Alinhar no meio", "Alinear en el medio"), "vertical_align_center", "vertical", "center");
  align("valign:bottom", L("Bottom align", "Alinhar embaixo", "Alinear en la parte inferior"), "vertical_align_bottom", "vertical", "bottom");
  cmd({ id: "indent", label: L("Increase indent", "Aumentar recuo", "Aumentar sangr\xEDa"), icon: "format_indent_increase", supports: has("setAlignment"), isEnabled: loaded2, run: () => el.setAlignment({ horizontal: fmt().horizontal === "right" ? "right" : "left", indent: indentOf(el) + 1 }) });
  cmd({ id: "outdent", label: L("Decrease indent", "Diminuir recuo", "Disminuir sangr\xEDa"), icon: "format_indent_decrease", supports: has("setAlignment"), isEnabled: () => loaded2() && indentOf(el) > 0, run: () => el.setAlignment({ indent: Math.max(0, indentOf(el) - 1) }) });
  cmd({ id: "wrap", label: L("Wrap text", "Quebrar texto automaticamente", "Ajustar texto"), icon: "wrap_text", supports: has("setAlignment"), isEnabled: loaded2, isChecked: () => loaded2() && fmt().wrap, run: () => el.setAlignment({ wrapText: !fmt().wrap }) });
  cmd({ id: "merge:center", label: L("Merge & center", "Mesclar e centralizar", "Combinar y centrar"), icon: "cell_merge", supports: has("merge"), isEnabled: loaded2, isChecked: () => loaded2() && fmt().merged, run: () => fmt().merged ? el.unmerge() : ctl.merge("center") });
  cmd({ id: "merge:across", label: L("Merge across", "Mesclar atrav\xE9s", "Combinar horizontalmente"), icon: "cell_merge", supports: has("merge"), isEnabled: loaded2, run: () => ctl.merge("across") });
  cmd({ id: "merge:cells", label: L("Merge cells", "Mesclar c\xE9lulas", "Combinar celdas"), icon: "cell_merge", supports: has("merge"), isEnabled: loaded2, run: () => ctl.merge("cells") });
  cmd({ id: "merge:off", label: L("Unmerge cells", "Desfazer mesclagem", "Separar celdas"), icon: ICONS.unmerge, supports: has("unmerge"), isEnabled: loaded2, run: () => el.unmerge() });
  numFmt("general", L("General", "Geral", "General"), ICONS.general, "Ctrl+Shift+`");
  numFmt("number", L("Number", "N\xFAmero", "N\xFAmero"), "numbers", "Ctrl+Shift+1");
  numFmt("currency", L("Currency", "Moeda", "Moneda"), ICONS.currency, "Ctrl+Shift+4");
  numFmt("accounting", L("Accounting", "Cont\xE1bil", "Contabilidad"), ICONS.accounting);
  numFmt("shortDate", L("Short date", "Data abreviada", "Fecha corta"), "calendar_today", "Ctrl+Shift+3");
  numFmt("longDate", L("Long date", "Data completa", "Fecha larga"), ICONS.longDate);
  numFmt("time", L("Time", "Hora", "Hora"), ICONS.time, "Ctrl+Shift+2");
  numFmt("percent", L("Percentage", "Porcentagem", "Porcentaje"), ICONS.percent);
  numFmt("fraction", L("Fraction", "Fra\xE7\xE3o", "Fracci\xF3n"), ICONS.fraction);
  numFmt("scientific", L("Scientific", "Cient\xEDfico", "Cient\xEDfica"), ICONS.scientific, "Ctrl+Shift+6");
  numFmt("text", L("Text", "Texto", "Texto"), "title");
  cmd({ id: "numfmt:percent0", label: L("Percent style", "Estilo de porcentagem", "Estilo porcentual"), icon: ICONS.percent, shortcut: "Ctrl+Shift+5", supports: has("setNumberFormat"), isEnabled: loaded2, run: () => el.setNumberFormat("percent0") });
  cmd({ id: "numfmt:comma", label: L("Comma style", "Separador de milhares", "Estilo de millares"), icon: ICONS.comma, supports: has("setNumberFormat"), isEnabled: loaded2, run: () => el.setNumberFormat("comma") });
  cmd({ id: "numfmt:custom", label: L("More number formats\u2026", "Mais formatos de n\xFAmero\u2026", "M\xE1s formatos de n\xFAmero\u2026"), icon: "tune", supports: has("setNumberFormat"), isEnabled: loaded2, run: () => ctl.customNumberFormat() });
  cmd({ id: "decimal:inc", label: L("Increase decimal", "Aumentar casas decimais", "Aumentar decimales"), icon: ICONS.decimalInc, supports: has("adjustDecimals"), isEnabled: loaded2, run: () => el.adjustDecimals(1) });
  cmd({ id: "decimal:dec", label: L("Decrease decimal", "Diminuir casas decimais", "Disminuir decimales"), icon: ICONS.decimalDec, supports: has("adjustDecimals"), isEnabled: loaded2, run: () => el.adjustDecimals(-1) });
  cmd({ id: "dlg:formatCells", label: L("Format cells\u2026", "Formatar c\xE9lulas\u2026", "Formato de celdas\u2026"), icon: "tune", shortcut: "Ctrl+1", supports: has("setFormat"), isEnabled: loaded2, run: () => ctl.formatCells() });
  for (const [k, en, pt, es, icon, sc] of [
    ["bottom", "Bottom border", "Borda inferior", "Borde inferior", "border_bottom", void 0],
    ["top", "Top border", "Borda superior", "Borde superior", "border_top", void 0],
    ["left", "Left border", "Borda esquerda", "Borde izquierdo", "border_left", void 0],
    ["right", "Right border", "Borda direita", "Borde derecho", "border_right", void 0],
    ["none", "No border", "Sem borda", "Sin borde", "border_clear", "Ctrl+Shift+-"],
    ["all", "All borders", "Todas as bordas", "Todos los bordes", "border_all", void 0],
    ["outside", "Outside borders", "Bordas externas", "Bordes externos", "border_outer", "Ctrl+Shift+7"],
    ["thickOutside", "Thick outside borders", "Bordas externas espessas", "Borde de cuadro grueso", "border_style", void 0]
  ]) cmd({ id: `borders:${k}`, label: L(en, pt, es), icon, ...sc ? { shortcut: sc } : {}, supports: has("setBorders"), isEnabled: loaded2, run: () => el.setBorders(k) });
  cmd({ id: "row:height", label: L("Row height\u2026", "Altura da linha\u2026", "Alto de fila\u2026"), icon: "height", supports: has("setRowHeight"), isEnabled: loaded2, run: () => ctl.rowHeight() });
  cmd({ id: "row:autofit", label: L("AutoFit row height", "AutoAjuste da altura da linha", "Autoajustar alto de fila"), icon: "unfold_more", supports: has("autofitRows"), isEnabled: loaded2, run: () => el.autofitRows() });
  cmd({ id: "col:width", label: L("Column width\u2026", "Largura da coluna\u2026", "Ancho de columna\u2026"), icon: "width", supports: has("setColumnWidth"), isEnabled: loaded2, run: () => ctl.columnWidth() });
  cmd({ id: "col:autofit", label: L("AutoFit column width", "AutoAjuste da largura da coluna", "Autoajustar ancho de columnas"), icon: "width_normal", supports: has("autofitColumns"), isEnabled: loaded2, run: () => el.autofitColumns() });
  cmd({ id: "row:hide", label: L("Hide rows", "Ocultar linhas", "Ocultar filas"), icon: "visibility_off", shortcut: "Ctrl+9", supports: has("setHidden"), isEnabled: loaded2, run: () => el.setHidden("rows", true) });
  cmd({ id: "row:unhide", label: L("Unhide rows", "Reexibir linhas", "Mostrar filas"), icon: "visibility", shortcut: "Ctrl+Shift+9", supports: has("setHidden"), isEnabled: loaded2, run: () => el.setHidden("rows", false) });
  cmd({ id: "col:hide", label: L("Hide columns", "Ocultar colunas", "Ocultar columnas"), icon: "visibility_off", shortcut: "Ctrl+0", supports: has("setHidden"), isEnabled: loaded2, run: () => el.setHidden("cols", true) });
  cmd({ id: "col:unhide", label: L("Unhide columns", "Reexibir colunas", "Mostrar columnas"), icon: "visibility", supports: has("setHidden"), isEnabled: loaded2, run: () => el.setHidden("cols", false) });
  cmd({ id: "shortcuts", label: L("Keyboard shortcuts", "Atalhos de teclado", "M\xE9todos abreviados de teclado"), icon: "keyboard", run: () => ctl.shortcuts() });
  cmd({ id: "about", label: L("About Universal Sheet", "Sobre o Universal Sheet", "Acerca de Universal Sheet"), icon: "info", supports: () => el.hasAttribute("about"), run: () => ctl.about() });
}
function nextZoom(z, dir) {
  const pct = Math.round(z * 100);
  const list = [40, ...ZOOMS.filter((x) => x >= 50 && x <= 300)];
  const next = dir > 0 ? list.find((x) => x > pct) ?? 300 : [...list].reverse().find((x) => x < pct) ?? 40;
  return next / 100;
}
var FONT_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72];
function stepSize(size, dir) {
  if (dir > 0) return FONT_SIZES.find((s) => s > size) ?? Math.min(409, Math.ceil(size / 10) * 10 + 10);
  return [...FONT_SIZES].reverse().find((s) => s < size) ?? Math.max(1, size - 1);
}
function indentOf(el) {
  return el.getCellFormat().indent;
}

// ../../../../../../sheet/node_modules/@material/material-color-utilities/utils/math_utils.js
function signum(num2) {
  if (num2 < 0) {
    return -1;
  } else if (num2 === 0) {
    return 0;
  } else {
    return 1;
  }
}
function lerp(start, stop, amount) {
  return (1 - amount) * start + amount * stop;
}
function clampInt(min, max, input) {
  if (input < min) {
    return min;
  } else if (input > max) {
    return max;
  }
  return input;
}
function clampDouble(min, max, input) {
  if (input < min) {
    return min;
  } else if (input > max) {
    return max;
  }
  return input;
}
function sanitizeDegreesInt(degrees) {
  degrees = degrees % 360;
  if (degrees < 0) {
    degrees = degrees + 360;
  }
  return degrees;
}
function sanitizeDegreesDouble(degrees) {
  degrees = degrees % 360;
  if (degrees < 0) {
    degrees = degrees + 360;
  }
  return degrees;
}
function differenceDegrees(a, b) {
  return 180 - Math.abs(Math.abs(a - b) - 180);
}
function matrixMultiply(row, matrix) {
  const a = row[0] * matrix[0][0] + row[1] * matrix[0][1] + row[2] * matrix[0][2];
  const b = row[0] * matrix[1][0] + row[1] * matrix[1][1] + row[2] * matrix[1][2];
  const c = row[0] * matrix[2][0] + row[1] * matrix[2][1] + row[2] * matrix[2][2];
  return [a, b, c];
}

// ../../../../../../sheet/node_modules/@material/material-color-utilities/utils/color_utils.js
var SRGB_TO_XYZ = [
  [0.41233895, 0.35762064, 0.18051042],
  [0.2126, 0.7152, 0.0722],
  [0.01932141, 0.11916382, 0.95034478]
];
var XYZ_TO_SRGB = [
  [
    3.2413774792388685,
    -1.5376652402851851,
    -0.49885366846268053
  ],
  [
    -0.9691452513005321,
    1.8758853451067872,
    0.04156585616912061
  ],
  [
    0.05562093689691305,
    -0.20395524564742123,
    1.0571799111220335
  ]
];
var WHITE_POINT_D65 = [95.047, 100, 108.883];
function argbFromRgb(red, green, blue) {
  return (255 << 24 | (red & 255) << 16 | (green & 255) << 8 | blue & 255) >>> 0;
}
function argbFromLinrgb(linrgb) {
  const r = delinearized(linrgb[0]);
  const g = delinearized(linrgb[1]);
  const b = delinearized(linrgb[2]);
  return argbFromRgb(r, g, b);
}
function redFromArgb(argb) {
  return argb >> 16 & 255;
}
function greenFromArgb(argb) {
  return argb >> 8 & 255;
}
function blueFromArgb(argb) {
  return argb & 255;
}
function argbFromXyz(x, y, z) {
  const matrix = XYZ_TO_SRGB;
  const linearR = matrix[0][0] * x + matrix[0][1] * y + matrix[0][2] * z;
  const linearG = matrix[1][0] * x + matrix[1][1] * y + matrix[1][2] * z;
  const linearB = matrix[2][0] * x + matrix[2][1] * y + matrix[2][2] * z;
  const r = delinearized(linearR);
  const g = delinearized(linearG);
  const b = delinearized(linearB);
  return argbFromRgb(r, g, b);
}
function xyzFromArgb(argb) {
  const r = linearized(redFromArgb(argb));
  const g = linearized(greenFromArgb(argb));
  const b = linearized(blueFromArgb(argb));
  return matrixMultiply([r, g, b], SRGB_TO_XYZ);
}
function argbFromLstar(lstar) {
  const y = yFromLstar(lstar);
  const component = delinearized(y);
  return argbFromRgb(component, component, component);
}
function lstarFromArgb(argb) {
  const y = xyzFromArgb(argb)[1];
  return 116 * labF(y / 100) - 16;
}
function yFromLstar(lstar) {
  return 100 * labInvf((lstar + 16) / 116);
}
function lstarFromY(y) {
  return labF(y / 100) * 116 - 16;
}
function linearized(rgbComponent) {
  const normalized = rgbComponent / 255;
  if (normalized <= 0.040449936) {
    return normalized / 12.92 * 100;
  } else {
    return Math.pow((normalized + 0.055) / 1.055, 2.4) * 100;
  }
}
function delinearized(rgbComponent) {
  const normalized = rgbComponent / 100;
  let delinearized2 = 0;
  if (normalized <= 31308e-7) {
    delinearized2 = normalized * 12.92;
  } else {
    delinearized2 = 1.055 * Math.pow(normalized, 1 / 2.4) - 0.055;
  }
  return clampInt(0, 255, Math.round(delinearized2 * 255));
}
function whitePointD65() {
  return WHITE_POINT_D65;
}
function labF(t2) {
  const e = 216 / 24389;
  const kappa = 24389 / 27;
  if (t2 > e) {
    return Math.pow(t2, 1 / 3);
  } else {
    return (kappa * t2 + 16) / 116;
  }
}
function labInvf(ft) {
  const e = 216 / 24389;
  const kappa = 24389 / 27;
  const ft3 = ft * ft * ft;
  if (ft3 > e) {
    return ft3;
  } else {
    return (116 * ft - 16) / kappa;
  }
}

// ../../../../../../sheet/node_modules/@material/material-color-utilities/hct/viewing_conditions.js
var ViewingConditions = class _ViewingConditions {
  /**
   * Create ViewingConditions from a simple, physically relevant, set of
   * parameters.
   *
   * @param whitePoint White point, measured in the XYZ color space.
   *     default = D65, or sunny day afternoon
   * @param adaptingLuminance The luminance of the adapting field. Informally,
   *     how bright it is in the room where the color is viewed. Can be
   *     calculated from lux by multiplying lux by 0.0586. default = 11.72,
   *     or 200 lux.
   * @param backgroundLstar The lightness of the area surrounding the color.
   *     measured by L* in L*a*b*. default = 50.0
   * @param surround A general description of the lighting surrounding the
   *     color. 0 is pitch dark, like watching a movie in a theater. 1.0 is a
   *     dimly light room, like watching TV at home at night. 2.0 means there
   *     is no difference between the lighting on the color and around it.
   *     default = 2.0
   * @param discountingIlluminant Whether the eye accounts for the tint of the
   *     ambient lighting, such as knowing an apple is still red in green light.
   *     default = false, the eye does not perform this process on
   *       self-luminous objects like displays.
   */
  static make(whitePoint = whitePointD65(), adaptingLuminance = 200 / Math.PI * yFromLstar(50) / 100, backgroundLstar = 50, surround = 2, discountingIlluminant = false) {
    const xyz = whitePoint;
    const rW = xyz[0] * 0.401288 + xyz[1] * 0.650173 + xyz[2] * -0.051461;
    const gW = xyz[0] * -0.250268 + xyz[1] * 1.204414 + xyz[2] * 0.045854;
    const bW = xyz[0] * -2079e-6 + xyz[1] * 0.048952 + xyz[2] * 0.953127;
    const f = 0.8 + surround / 10;
    const c = f >= 0.9 ? lerp(0.59, 0.69, (f - 0.9) * 10) : lerp(0.525, 0.59, (f - 0.8) * 10);
    let d = discountingIlluminant ? 1 : f * (1 - 1 / 3.6 * Math.exp((-adaptingLuminance - 42) / 92));
    d = d > 1 ? 1 : d < 0 ? 0 : d;
    const nc = f;
    const rgbD = [
      d * (100 / rW) + 1 - d,
      d * (100 / gW) + 1 - d,
      d * (100 / bW) + 1 - d
    ];
    const k = 1 / (5 * adaptingLuminance + 1);
    const k4 = k * k * k * k;
    const k4F = 1 - k4;
    const fl = k4 * adaptingLuminance + 0.1 * k4F * k4F * Math.cbrt(5 * adaptingLuminance);
    const n = yFromLstar(backgroundLstar) / whitePoint[1];
    const z = 1.48 + Math.sqrt(n);
    const nbb = 0.725 / Math.pow(n, 0.2);
    const ncb = nbb;
    const rgbAFactors = [
      Math.pow(fl * rgbD[0] * rW / 100, 0.42),
      Math.pow(fl * rgbD[1] * gW / 100, 0.42),
      Math.pow(fl * rgbD[2] * bW / 100, 0.42)
    ];
    const rgbA = [
      400 * rgbAFactors[0] / (rgbAFactors[0] + 27.13),
      400 * rgbAFactors[1] / (rgbAFactors[1] + 27.13),
      400 * rgbAFactors[2] / (rgbAFactors[2] + 27.13)
    ];
    const aw = (2 * rgbA[0] + rgbA[1] + 0.05 * rgbA[2]) * nbb;
    return new _ViewingConditions(n, aw, nbb, ncb, c, nc, rgbD, fl, Math.pow(fl, 0.25), z);
  }
  /**
   * Parameters are intermediate values of the CAM16 conversion process. Their
   * names are shorthand for technical color science terminology, this class
   * would not benefit from documenting them individually. A brief overview
   * is available in the CAM16 specification, and a complete overview requires
   * a color science textbook, such as Fairchild's Color Appearance Models.
   */
  constructor(n, aw, nbb, ncb, c, nc, rgbD, fl, fLRoot, z) {
    this.n = n;
    this.aw = aw;
    this.nbb = nbb;
    this.ncb = ncb;
    this.c = c;
    this.nc = nc;
    this.rgbD = rgbD;
    this.fl = fl;
    this.fLRoot = fLRoot;
    this.z = z;
  }
};
ViewingConditions.DEFAULT = ViewingConditions.make();

// ../../../../../../sheet/node_modules/@material/material-color-utilities/hct/cam16.js
var Cam16 = class _Cam16 {
  /**
   * All of the CAM16 dimensions can be calculated from 3 of the dimensions, in
   * the following combinations:
   *      -  {j or q} and {c, m, or s} and hue
   *      - jstar, astar, bstar
   * Prefer using a static method that constructs from 3 of those dimensions.
   * This constructor is intended for those methods to use to return all
   * possible dimensions.
   *
   * @param hue
   * @param chroma informally, colorfulness / color intensity. like saturation
   *     in HSL, except perceptually accurate.
   * @param j lightness
   * @param q brightness; ratio of lightness to white point's lightness
   * @param m colorfulness
   * @param s saturation; ratio of chroma to white point's chroma
   * @param jstar CAM16-UCS J coordinate
   * @param astar CAM16-UCS a coordinate
   * @param bstar CAM16-UCS b coordinate
   */
  constructor(hue, chroma, j, q, m, s, jstar, astar, bstar) {
    this.hue = hue;
    this.chroma = chroma;
    this.j = j;
    this.q = q;
    this.m = m;
    this.s = s;
    this.jstar = jstar;
    this.astar = astar;
    this.bstar = bstar;
  }
  /**
   * CAM16 instances also have coordinates in the CAM16-UCS space, called J*,
   * a*, b*, or jstar, astar, bstar in code. CAM16-UCS is included in the CAM16
   * specification, and is used to measure distances between colors.
   */
  distance(other) {
    const dJ = this.jstar - other.jstar;
    const dA = this.astar - other.astar;
    const dB = this.bstar - other.bstar;
    const dEPrime = Math.sqrt(dJ * dJ + dA * dA + dB * dB);
    const dE = 1.41 * Math.pow(dEPrime, 0.63);
    return dE;
  }
  /**
   * @param argb ARGB representation of a color.
   * @return CAM16 color, assuming the color was viewed in default viewing
   *     conditions.
   */
  static fromInt(argb) {
    return _Cam16.fromIntInViewingConditions(argb, ViewingConditions.DEFAULT);
  }
  /**
   * @param argb ARGB representation of a color.
   * @param viewingConditions Information about the environment where the color
   *     was observed.
   * @return CAM16 color.
   */
  static fromIntInViewingConditions(argb, viewingConditions) {
    const red = (argb & 16711680) >> 16;
    const green = (argb & 65280) >> 8;
    const blue = argb & 255;
    const redL = linearized(red);
    const greenL = linearized(green);
    const blueL = linearized(blue);
    const x = 0.41233895 * redL + 0.35762064 * greenL + 0.18051042 * blueL;
    const y = 0.2126 * redL + 0.7152 * greenL + 0.0722 * blueL;
    const z = 0.01932141 * redL + 0.11916382 * greenL + 0.95034478 * blueL;
    const rC = 0.401288 * x + 0.650173 * y - 0.051461 * z;
    const gC = -0.250268 * x + 1.204414 * y + 0.045854 * z;
    const bC = -2079e-6 * x + 0.048952 * y + 0.953127 * z;
    const rD = viewingConditions.rgbD[0] * rC;
    const gD = viewingConditions.rgbD[1] * gC;
    const bD = viewingConditions.rgbD[2] * bC;
    const rAF = Math.pow(viewingConditions.fl * Math.abs(rD) / 100, 0.42);
    const gAF = Math.pow(viewingConditions.fl * Math.abs(gD) / 100, 0.42);
    const bAF = Math.pow(viewingConditions.fl * Math.abs(bD) / 100, 0.42);
    const rA = signum(rD) * 400 * rAF / (rAF + 27.13);
    const gA = signum(gD) * 400 * gAF / (gAF + 27.13);
    const bA = signum(bD) * 400 * bAF / (bAF + 27.13);
    const a = (11 * rA + -12 * gA + bA) / 11;
    const b = (rA + gA - 2 * bA) / 9;
    const u = (20 * rA + 20 * gA + 21 * bA) / 20;
    const p2 = (40 * rA + 20 * gA + bA) / 20;
    const atan2 = Math.atan2(b, a);
    const atanDegrees = atan2 * 180 / Math.PI;
    const hue = atanDegrees < 0 ? atanDegrees + 360 : atanDegrees >= 360 ? atanDegrees - 360 : atanDegrees;
    const hueRadians = hue * Math.PI / 180;
    const ac = p2 * viewingConditions.nbb;
    const j = 100 * Math.pow(ac / viewingConditions.aw, viewingConditions.c * viewingConditions.z);
    const q = 4 / viewingConditions.c * Math.sqrt(j / 100) * (viewingConditions.aw + 4) * viewingConditions.fLRoot;
    const huePrime = hue < 20.14 ? hue + 360 : hue;
    const eHue = 0.25 * (Math.cos(huePrime * Math.PI / 180 + 2) + 3.8);
    const p1 = 5e4 / 13 * eHue * viewingConditions.nc * viewingConditions.ncb;
    const t2 = p1 * Math.sqrt(a * a + b * b) / (u + 0.305);
    const alpha = Math.pow(t2, 0.9) * Math.pow(1.64 - Math.pow(0.29, viewingConditions.n), 0.73);
    const c = alpha * Math.sqrt(j / 100);
    const m = c * viewingConditions.fLRoot;
    const s = 50 * Math.sqrt(alpha * viewingConditions.c / (viewingConditions.aw + 4));
    const jstar = (1 + 100 * 7e-3) * j / (1 + 7e-3 * j);
    const mstar = 1 / 0.0228 * Math.log(1 + 0.0228 * m);
    const astar = mstar * Math.cos(hueRadians);
    const bstar = mstar * Math.sin(hueRadians);
    return new _Cam16(hue, c, j, q, m, s, jstar, astar, bstar);
  }
  /**
   * @param j CAM16 lightness
   * @param c CAM16 chroma
   * @param h CAM16 hue
   */
  static fromJch(j, c, h) {
    return _Cam16.fromJchInViewingConditions(j, c, h, ViewingConditions.DEFAULT);
  }
  /**
   * @param j CAM16 lightness
   * @param c CAM16 chroma
   * @param h CAM16 hue
   * @param viewingConditions Information about the environment where the color
   *     was observed.
   */
  static fromJchInViewingConditions(j, c, h, viewingConditions) {
    const q = 4 / viewingConditions.c * Math.sqrt(j / 100) * (viewingConditions.aw + 4) * viewingConditions.fLRoot;
    const m = c * viewingConditions.fLRoot;
    const alpha = c / Math.sqrt(j / 100);
    const s = 50 * Math.sqrt(alpha * viewingConditions.c / (viewingConditions.aw + 4));
    const hueRadians = h * Math.PI / 180;
    const jstar = (1 + 100 * 7e-3) * j / (1 + 7e-3 * j);
    const mstar = 1 / 0.0228 * Math.log(1 + 0.0228 * m);
    const astar = mstar * Math.cos(hueRadians);
    const bstar = mstar * Math.sin(hueRadians);
    return new _Cam16(h, c, j, q, m, s, jstar, astar, bstar);
  }
  /**
   * @param jstar CAM16-UCS lightness.
   * @param astar CAM16-UCS a dimension. Like a* in L*a*b*, it is a Cartesian
   *     coordinate on the Y axis.
   * @param bstar CAM16-UCS b dimension. Like a* in L*a*b*, it is a Cartesian
   *     coordinate on the X axis.
   */
  static fromUcs(jstar, astar, bstar) {
    return _Cam16.fromUcsInViewingConditions(jstar, astar, bstar, ViewingConditions.DEFAULT);
  }
  /**
   * @param jstar CAM16-UCS lightness.
   * @param astar CAM16-UCS a dimension. Like a* in L*a*b*, it is a Cartesian
   *     coordinate on the Y axis.
   * @param bstar CAM16-UCS b dimension. Like a* in L*a*b*, it is a Cartesian
   *     coordinate on the X axis.
   * @param viewingConditions Information about the environment where the color
   *     was observed.
   */
  static fromUcsInViewingConditions(jstar, astar, bstar, viewingConditions) {
    const a = astar;
    const b = bstar;
    const m = Math.sqrt(a * a + b * b);
    const M = (Math.exp(m * 0.0228) - 1) / 0.0228;
    const c = M / viewingConditions.fLRoot;
    let h = Math.atan2(b, a) * (180 / Math.PI);
    if (h < 0) {
      h += 360;
    }
    const j = jstar / (1 - (jstar - 100) * 7e-3);
    return _Cam16.fromJchInViewingConditions(j, c, h, viewingConditions);
  }
  /**
   *  @return ARGB representation of color, assuming the color was viewed in
   *     default viewing conditions, which are near-identical to the default
   *     viewing conditions for sRGB.
   */
  toInt() {
    return this.viewed(ViewingConditions.DEFAULT);
  }
  /**
   * @param viewingConditions Information about the environment where the color
   *     will be viewed.
   * @return ARGB representation of color
   */
  viewed(viewingConditions) {
    const alpha = this.chroma === 0 || this.j === 0 ? 0 : this.chroma / Math.sqrt(this.j / 100);
    const t2 = Math.pow(alpha / Math.pow(1.64 - Math.pow(0.29, viewingConditions.n), 0.73), 1 / 0.9);
    const hRad = this.hue * Math.PI / 180;
    const eHue = 0.25 * (Math.cos(hRad + 2) + 3.8);
    const ac = viewingConditions.aw * Math.pow(this.j / 100, 1 / viewingConditions.c / viewingConditions.z);
    const p1 = eHue * (5e4 / 13) * viewingConditions.nc * viewingConditions.ncb;
    const p2 = ac / viewingConditions.nbb;
    const hSin = Math.sin(hRad);
    const hCos = Math.cos(hRad);
    const gamma = 23 * (p2 + 0.305) * t2 / (23 * p1 + 11 * t2 * hCos + 108 * t2 * hSin);
    const a = gamma * hCos;
    const b = gamma * hSin;
    const rA = (460 * p2 + 451 * a + 288 * b) / 1403;
    const gA = (460 * p2 - 891 * a - 261 * b) / 1403;
    const bA = (460 * p2 - 220 * a - 6300 * b) / 1403;
    const rCBase = Math.max(0, 27.13 * Math.abs(rA) / (400 - Math.abs(rA)));
    const rC = signum(rA) * (100 / viewingConditions.fl) * Math.pow(rCBase, 1 / 0.42);
    const gCBase = Math.max(0, 27.13 * Math.abs(gA) / (400 - Math.abs(gA)));
    const gC = signum(gA) * (100 / viewingConditions.fl) * Math.pow(gCBase, 1 / 0.42);
    const bCBase = Math.max(0, 27.13 * Math.abs(bA) / (400 - Math.abs(bA)));
    const bC = signum(bA) * (100 / viewingConditions.fl) * Math.pow(bCBase, 1 / 0.42);
    const rF = rC / viewingConditions.rgbD[0];
    const gF = gC / viewingConditions.rgbD[1];
    const bF = bC / viewingConditions.rgbD[2];
    const x = 1.86206786 * rF - 1.01125463 * gF + 0.14918677 * bF;
    const y = 0.38752654 * rF + 0.62144744 * gF - 897398e-8 * bF;
    const z = -0.0158415 * rF - 0.03412294 * gF + 1.04996444 * bF;
    const argb = argbFromXyz(x, y, z);
    return argb;
  }
  /// Given color expressed in XYZ and viewed in [viewingConditions], convert to
  /// CAM16.
  static fromXyzInViewingConditions(x, y, z, viewingConditions) {
    const rC = 0.401288 * x + 0.650173 * y - 0.051461 * z;
    const gC = -0.250268 * x + 1.204414 * y + 0.045854 * z;
    const bC = -2079e-6 * x + 0.048952 * y + 0.953127 * z;
    const rD = viewingConditions.rgbD[0] * rC;
    const gD = viewingConditions.rgbD[1] * gC;
    const bD = viewingConditions.rgbD[2] * bC;
    const rAF = Math.pow(viewingConditions.fl * Math.abs(rD) / 100, 0.42);
    const gAF = Math.pow(viewingConditions.fl * Math.abs(gD) / 100, 0.42);
    const bAF = Math.pow(viewingConditions.fl * Math.abs(bD) / 100, 0.42);
    const rA = signum(rD) * 400 * rAF / (rAF + 27.13);
    const gA = signum(gD) * 400 * gAF / (gAF + 27.13);
    const bA = signum(bD) * 400 * bAF / (bAF + 27.13);
    const a = (11 * rA + -12 * gA + bA) / 11;
    const b = (rA + gA - 2 * bA) / 9;
    const u = (20 * rA + 20 * gA + 21 * bA) / 20;
    const p2 = (40 * rA + 20 * gA + bA) / 20;
    const atan2 = Math.atan2(b, a);
    const atanDegrees = atan2 * 180 / Math.PI;
    const hue = atanDegrees < 0 ? atanDegrees + 360 : atanDegrees >= 360 ? atanDegrees - 360 : atanDegrees;
    const hueRadians = hue * Math.PI / 180;
    const ac = p2 * viewingConditions.nbb;
    const J = 100 * Math.pow(ac / viewingConditions.aw, viewingConditions.c * viewingConditions.z);
    const Q = 4 / viewingConditions.c * Math.sqrt(J / 100) * (viewingConditions.aw + 4) * viewingConditions.fLRoot;
    const huePrime = hue < 20.14 ? hue + 360 : hue;
    const eHue = 1 / 4 * (Math.cos(huePrime * Math.PI / 180 + 2) + 3.8);
    const p1 = 5e4 / 13 * eHue * viewingConditions.nc * viewingConditions.ncb;
    const t2 = p1 * Math.sqrt(a * a + b * b) / (u + 0.305);
    const alpha = Math.pow(t2, 0.9) * Math.pow(1.64 - Math.pow(0.29, viewingConditions.n), 0.73);
    const C = alpha * Math.sqrt(J / 100);
    const M = C * viewingConditions.fLRoot;
    const s = 50 * Math.sqrt(alpha * viewingConditions.c / (viewingConditions.aw + 4));
    const jstar = (1 + 100 * 7e-3) * J / (1 + 7e-3 * J);
    const mstar = Math.log(1 + 0.0228 * M) / 0.0228;
    const astar = mstar * Math.cos(hueRadians);
    const bstar = mstar * Math.sin(hueRadians);
    return new _Cam16(hue, C, J, Q, M, s, jstar, astar, bstar);
  }
  /// XYZ representation of CAM16 seen in [viewingConditions].
  xyzInViewingConditions(viewingConditions) {
    const alpha = this.chroma === 0 || this.j === 0 ? 0 : this.chroma / Math.sqrt(this.j / 100);
    const t2 = Math.pow(alpha / Math.pow(1.64 - Math.pow(0.29, viewingConditions.n), 0.73), 1 / 0.9);
    const hRad = this.hue * Math.PI / 180;
    const eHue = 0.25 * (Math.cos(hRad + 2) + 3.8);
    const ac = viewingConditions.aw * Math.pow(this.j / 100, 1 / viewingConditions.c / viewingConditions.z);
    const p1 = eHue * (5e4 / 13) * viewingConditions.nc * viewingConditions.ncb;
    const p2 = ac / viewingConditions.nbb;
    const hSin = Math.sin(hRad);
    const hCos = Math.cos(hRad);
    const gamma = 23 * (p2 + 0.305) * t2 / (23 * p1 + 11 * t2 * hCos + 108 * t2 * hSin);
    const a = gamma * hCos;
    const b = gamma * hSin;
    const rA = (460 * p2 + 451 * a + 288 * b) / 1403;
    const gA = (460 * p2 - 891 * a - 261 * b) / 1403;
    const bA = (460 * p2 - 220 * a - 6300 * b) / 1403;
    const rCBase = Math.max(0, 27.13 * Math.abs(rA) / (400 - Math.abs(rA)));
    const rC = signum(rA) * (100 / viewingConditions.fl) * Math.pow(rCBase, 1 / 0.42);
    const gCBase = Math.max(0, 27.13 * Math.abs(gA) / (400 - Math.abs(gA)));
    const gC = signum(gA) * (100 / viewingConditions.fl) * Math.pow(gCBase, 1 / 0.42);
    const bCBase = Math.max(0, 27.13 * Math.abs(bA) / (400 - Math.abs(bA)));
    const bC = signum(bA) * (100 / viewingConditions.fl) * Math.pow(bCBase, 1 / 0.42);
    const rF = rC / viewingConditions.rgbD[0];
    const gF = gC / viewingConditions.rgbD[1];
    const bF = bC / viewingConditions.rgbD[2];
    const x = 1.86206786 * rF - 1.01125463 * gF + 0.14918677 * bF;
    const y = 0.38752654 * rF + 0.62144744 * gF - 897398e-8 * bF;
    const z = -0.0158415 * rF - 0.03412294 * gF + 1.04996444 * bF;
    return [x, y, z];
  }
};

// ../../../../../../sheet/node_modules/@material/material-color-utilities/hct/hct_solver.js
var HctSolver = class _HctSolver {
  /**
   * Sanitizes a small enough angle in radians.
   *
   * @param angle An angle in radians; must not deviate too much
   * from 0.
   * @return A coterminal angle between 0 and 2pi.
   */
  static sanitizeRadians(angle) {
    return (angle + Math.PI * 8) % (Math.PI * 2);
  }
  /**
   * Delinearizes an RGB component, returning a floating-point
   * number.
   *
   * @param rgbComponent 0.0 <= rgb_component <= 100.0, represents
   * linear R/G/B channel
   * @return 0.0 <= output <= 255.0, color channel converted to
   * regular RGB space
   */
  static trueDelinearized(rgbComponent) {
    const normalized = rgbComponent / 100;
    let delinearized2 = 0;
    if (normalized <= 31308e-7) {
      delinearized2 = normalized * 12.92;
    } else {
      delinearized2 = 1.055 * Math.pow(normalized, 1 / 2.4) - 0.055;
    }
    return delinearized2 * 255;
  }
  static chromaticAdaptation(component) {
    const af = Math.pow(Math.abs(component), 0.42);
    return signum(component) * 400 * af / (af + 27.13);
  }
  /**
   * Returns the hue of a linear RGB color in CAM16.
   *
   * @param linrgb The linear RGB coordinates of a color.
   * @return The hue of the color in CAM16, in radians.
   */
  static hueOf(linrgb) {
    const scaledDiscount = matrixMultiply(linrgb, _HctSolver.SCALED_DISCOUNT_FROM_LINRGB);
    const rA = _HctSolver.chromaticAdaptation(scaledDiscount[0]);
    const gA = _HctSolver.chromaticAdaptation(scaledDiscount[1]);
    const bA = _HctSolver.chromaticAdaptation(scaledDiscount[2]);
    const a = (11 * rA + -12 * gA + bA) / 11;
    const b = (rA + gA - 2 * bA) / 9;
    return Math.atan2(b, a);
  }
  static areInCyclicOrder(a, b, c) {
    const deltaAB = _HctSolver.sanitizeRadians(b - a);
    const deltaAC = _HctSolver.sanitizeRadians(c - a);
    return deltaAB < deltaAC;
  }
  /**
   * Solves the lerp equation.
   *
   * @param source The starting number.
   * @param mid The number in the middle.
   * @param target The ending number.
   * @return A number t such that lerp(source, target, t) = mid.
   */
  static intercept(source, mid, target) {
    return (mid - source) / (target - source);
  }
  static lerpPoint(source, t2, target) {
    return [
      source[0] + (target[0] - source[0]) * t2,
      source[1] + (target[1] - source[1]) * t2,
      source[2] + (target[2] - source[2]) * t2
    ];
  }
  /**
   * Intersects a segment with a plane.
   *
   * @param source The coordinates of point A.
   * @param coordinate The R-, G-, or B-coordinate of the plane.
   * @param target The coordinates of point B.
   * @param axis The axis the plane is perpendicular with. (0: R, 1:
   * G, 2: B)
   * @return The intersection point of the segment AB with the plane
   * R=coordinate, G=coordinate, or B=coordinate
   */
  static setCoordinate(source, coordinate, target, axis) {
    const t2 = _HctSolver.intercept(source[axis], coordinate, target[axis]);
    return _HctSolver.lerpPoint(source, t2, target);
  }
  static isBounded(x) {
    return 0 <= x && x <= 100;
  }
  /**
   * Returns the nth possible vertex of the polygonal intersection.
   *
   * @param y The Y value of the plane.
   * @param n The zero-based index of the point. 0 <= n <= 11.
   * @return The nth possible vertex of the polygonal intersection
   * of the y plane and the RGB cube, in linear RGB coordinates, if
   * it exists. If this possible vertex lies outside of the cube,
   * [-1.0, -1.0, -1.0] is returned.
   */
  static nthVertex(y, n) {
    const kR = _HctSolver.Y_FROM_LINRGB[0];
    const kG = _HctSolver.Y_FROM_LINRGB[1];
    const kB = _HctSolver.Y_FROM_LINRGB[2];
    const coordA = n % 4 <= 1 ? 0 : 100;
    const coordB = n % 2 === 0 ? 0 : 100;
    if (n < 4) {
      const g = coordA;
      const b = coordB;
      const r = (y - g * kG - b * kB) / kR;
      if (_HctSolver.isBounded(r)) {
        return [r, g, b];
      } else {
        return [-1, -1, -1];
      }
    } else if (n < 8) {
      const b = coordA;
      const r = coordB;
      const g = (y - r * kR - b * kB) / kG;
      if (_HctSolver.isBounded(g)) {
        return [r, g, b];
      } else {
        return [-1, -1, -1];
      }
    } else {
      const r = coordA;
      const g = coordB;
      const b = (y - r * kR - g * kG) / kB;
      if (_HctSolver.isBounded(b)) {
        return [r, g, b];
      } else {
        return [-1, -1, -1];
      }
    }
  }
  /**
   * Finds the segment containing the desired color.
   *
   * @param y The Y value of the color.
   * @param targetHue The hue of the color.
   * @return A list of two sets of linear RGB coordinates, each
   * corresponding to an endpoint of the segment containing the
   * desired color.
   */
  static bisectToSegment(y, targetHue) {
    let left = [-1, -1, -1];
    let right = left;
    let leftHue = 0;
    let rightHue = 0;
    let initialized = false;
    let uncut = true;
    for (let n = 0; n < 12; n++) {
      const mid = _HctSolver.nthVertex(y, n);
      if (mid[0] < 0) {
        continue;
      }
      const midHue = _HctSolver.hueOf(mid);
      if (!initialized) {
        left = mid;
        right = mid;
        leftHue = midHue;
        rightHue = midHue;
        initialized = true;
        continue;
      }
      if (uncut || _HctSolver.areInCyclicOrder(leftHue, midHue, rightHue)) {
        uncut = false;
        if (_HctSolver.areInCyclicOrder(leftHue, targetHue, midHue)) {
          right = mid;
          rightHue = midHue;
        } else {
          left = mid;
          leftHue = midHue;
        }
      }
    }
    return [left, right];
  }
  static midpoint(a, b) {
    return [
      (a[0] + b[0]) / 2,
      (a[1] + b[1]) / 2,
      (a[2] + b[2]) / 2
    ];
  }
  static criticalPlaneBelow(x) {
    return Math.floor(x - 0.5);
  }
  static criticalPlaneAbove(x) {
    return Math.ceil(x - 0.5);
  }
  /**
   * Finds a color with the given Y and hue on the boundary of the
   * cube.
   *
   * @param y The Y value of the color.
   * @param targetHue The hue of the color.
   * @return The desired color, in linear RGB coordinates.
   */
  static bisectToLimit(y, targetHue) {
    const segment = _HctSolver.bisectToSegment(y, targetHue);
    let left = segment[0];
    let leftHue = _HctSolver.hueOf(left);
    let right = segment[1];
    for (let axis = 0; axis < 3; axis++) {
      if (left[axis] !== right[axis]) {
        let lPlane = -1;
        let rPlane = 255;
        if (left[axis] < right[axis]) {
          lPlane = _HctSolver.criticalPlaneBelow(_HctSolver.trueDelinearized(left[axis]));
          rPlane = _HctSolver.criticalPlaneAbove(_HctSolver.trueDelinearized(right[axis]));
        } else {
          lPlane = _HctSolver.criticalPlaneAbove(_HctSolver.trueDelinearized(left[axis]));
          rPlane = _HctSolver.criticalPlaneBelow(_HctSolver.trueDelinearized(right[axis]));
        }
        for (let i = 0; i < 8; i++) {
          if (Math.abs(rPlane - lPlane) <= 1) {
            break;
          } else {
            const mPlane = Math.floor((lPlane + rPlane) / 2);
            const midPlaneCoordinate = _HctSolver.CRITICAL_PLANES[mPlane];
            const mid = _HctSolver.setCoordinate(left, midPlaneCoordinate, right, axis);
            const midHue = _HctSolver.hueOf(mid);
            if (_HctSolver.areInCyclicOrder(leftHue, targetHue, midHue)) {
              right = mid;
              rPlane = mPlane;
            } else {
              left = mid;
              leftHue = midHue;
              lPlane = mPlane;
            }
          }
        }
      }
    }
    return _HctSolver.midpoint(left, right);
  }
  static inverseChromaticAdaptation(adapted) {
    const adaptedAbs = Math.abs(adapted);
    const base = Math.max(0, 27.13 * adaptedAbs / (400 - adaptedAbs));
    return signum(adapted) * Math.pow(base, 1 / 0.42);
  }
  /**
   * Finds a color with the given hue, chroma, and Y.
   *
   * @param hueRadians The desired hue in radians.
   * @param chroma The desired chroma.
   * @param y The desired Y.
   * @return The desired color as a hexadecimal integer, if found; 0
   * otherwise.
   */
  static findResultByJ(hueRadians, chroma, y) {
    let j = Math.sqrt(y) * 11;
    const viewingConditions = ViewingConditions.DEFAULT;
    const tInnerCoeff = 1 / Math.pow(1.64 - Math.pow(0.29, viewingConditions.n), 0.73);
    const eHue = 0.25 * (Math.cos(hueRadians + 2) + 3.8);
    const p1 = eHue * (5e4 / 13) * viewingConditions.nc * viewingConditions.ncb;
    const hSin = Math.sin(hueRadians);
    const hCos = Math.cos(hueRadians);
    for (let iterationRound = 0; iterationRound < 5; iterationRound++) {
      const jNormalized = j / 100;
      const alpha = chroma === 0 || j === 0 ? 0 : chroma / Math.sqrt(jNormalized);
      const t2 = Math.pow(alpha * tInnerCoeff, 1 / 0.9);
      const ac = viewingConditions.aw * Math.pow(jNormalized, 1 / viewingConditions.c / viewingConditions.z);
      const p2 = ac / viewingConditions.nbb;
      const gamma = 23 * (p2 + 0.305) * t2 / (23 * p1 + 11 * t2 * hCos + 108 * t2 * hSin);
      const a = gamma * hCos;
      const b = gamma * hSin;
      const rA = (460 * p2 + 451 * a + 288 * b) / 1403;
      const gA = (460 * p2 - 891 * a - 261 * b) / 1403;
      const bA = (460 * p2 - 220 * a - 6300 * b) / 1403;
      const rCScaled = _HctSolver.inverseChromaticAdaptation(rA);
      const gCScaled = _HctSolver.inverseChromaticAdaptation(gA);
      const bCScaled = _HctSolver.inverseChromaticAdaptation(bA);
      const linrgb = matrixMultiply([rCScaled, gCScaled, bCScaled], _HctSolver.LINRGB_FROM_SCALED_DISCOUNT);
      if (linrgb[0] < 0 || linrgb[1] < 0 || linrgb[2] < 0) {
        return 0;
      }
      const kR = _HctSolver.Y_FROM_LINRGB[0];
      const kG = _HctSolver.Y_FROM_LINRGB[1];
      const kB = _HctSolver.Y_FROM_LINRGB[2];
      const fnj = kR * linrgb[0] + kG * linrgb[1] + kB * linrgb[2];
      if (fnj <= 0) {
        return 0;
      }
      if (iterationRound === 4 || Math.abs(fnj - y) < 2e-3) {
        if (linrgb[0] > 100.01 || linrgb[1] > 100.01 || linrgb[2] > 100.01) {
          return 0;
        }
        return argbFromLinrgb(linrgb);
      }
      j = j - (fnj - y) * j / (2 * fnj);
    }
    return 0;
  }
  /**
   * Finds an sRGB color with the given hue, chroma, and L*, if
   * possible.
   *
   * @param hueDegrees The desired hue, in degrees.
   * @param chroma The desired chroma.
   * @param lstar The desired L*.
   * @return A hexadecimal representing the sRGB color. The color
   * has sufficiently close hue, chroma, and L* to the desired
   * values, if possible; otherwise, the hue and L* will be
   * sufficiently close, and chroma will be maximized.
   */
  static solveToInt(hueDegrees, chroma, lstar) {
    if (chroma < 1e-4 || lstar < 1e-4 || lstar > 99.9999) {
      return argbFromLstar(lstar);
    }
    hueDegrees = sanitizeDegreesDouble(hueDegrees);
    const hueRadians = hueDegrees / 180 * Math.PI;
    const y = yFromLstar(lstar);
    const exactAnswer = _HctSolver.findResultByJ(hueRadians, chroma, y);
    if (exactAnswer !== 0) {
      return exactAnswer;
    }
    const linrgb = _HctSolver.bisectToLimit(y, hueRadians);
    return argbFromLinrgb(linrgb);
  }
  /**
   * Finds an sRGB color with the given hue, chroma, and L*, if
   * possible.
   *
   * @param hueDegrees The desired hue, in degrees.
   * @param chroma The desired chroma.
   * @param lstar The desired L*.
   * @return An CAM16 object representing the sRGB color. The color
   * has sufficiently close hue, chroma, and L* to the desired
   * values, if possible; otherwise, the hue and L* will be
   * sufficiently close, and chroma will be maximized.
   */
  static solveToCam(hueDegrees, chroma, lstar) {
    return Cam16.fromInt(_HctSolver.solveToInt(hueDegrees, chroma, lstar));
  }
};
HctSolver.SCALED_DISCOUNT_FROM_LINRGB = [
  [
    0.001200833568784504,
    0.002389694492170889,
    2795742885861124e-19
  ],
  [
    5891086651375999e-19,
    0.0029785502573438758,
    3270666104008398e-19
  ],
  [
    10146692491640572e-20,
    5364214359186694e-19,
    0.0032979401770712076
  ]
];
HctSolver.LINRGB_FROM_SCALED_DISCOUNT = [
  [
    1373.2198709594231,
    -1100.4251190754821,
    -7.278681089101213
  ],
  [
    -271.815969077903,
    559.6580465940733,
    -32.46047482791194
  ],
  [
    1.9622899599665666,
    -57.173814538844006,
    308.7233197812385
  ]
];
HctSolver.Y_FROM_LINRGB = [0.2126, 0.7152, 0.0722];
HctSolver.CRITICAL_PLANES = [
  0.015176349177441876,
  0.045529047532325624,
  0.07588174588720938,
  0.10623444424209313,
  0.13658714259697685,
  0.16693984095186062,
  0.19729253930674434,
  0.2276452376616281,
  0.2579979360165119,
  0.28835063437139563,
  0.3188300904430532,
  0.350925934958123,
  0.3848314933096426,
  0.42057480301049466,
  0.458183274052838,
  0.4976837250274023,
  0.5391024159806381,
  0.5824650784040898,
  0.6277969426914107,
  0.6751227633498623,
  0.7244668422128921,
  0.775853049866786,
  0.829304845476233,
  0.8848452951698498,
  0.942497089126609,
  1.0022825574869039,
  1.0642236851973577,
  1.1283421258858297,
  1.1946592148522128,
  1.2631959812511864,
  1.3339731595349034,
  1.407011200216447,
  1.4823302800086415,
  1.5599503113873272,
  1.6398909516233677,
  1.7221716113234105,
  1.8068114625156377,
  1.8938294463134073,
  1.9832442801866852,
  2.075074464868551,
  2.1693382909216234,
  2.2660538449872063,
  2.36523901573795,
  2.4669114995532007,
  2.5710888059345764,
  2.6777882626779785,
  2.7870270208169257,
  2.898822059350997,
  3.0131901897720907,
  3.1301480604002863,
  3.2497121605402226,
  3.3718988244681087,
  3.4967242352587946,
  3.624204428461639,
  3.754355295633311,
  3.887192587735158,
  4.022731918402185,
  4.160988767090289,
  4.301978482107941,
  4.445716283538092,
  4.592217266055746,
  4.741496401646282,
  4.893568542229298,
  5.048448422192488,
  5.20615066083972,
  5.3666897647573375,
  5.5300801301023865,
  5.696336044816294,
  5.865471690767354,
  6.037501145825082,
  6.212438385869475,
  6.390297286737924,
  6.571091626112461,
  6.7548350853498045,
  6.941541251256611,
  7.131223617812143,
  7.323895587840543,
  7.5195704746346665,
  7.7182615035334345,
  7.919981813454504,
  8.124744458384042,
  8.332562408825165,
  8.543448553206703,
  8.757415699253682,
  8.974476575321063,
  9.194643831691977,
  9.417930041841839,
  9.644347703669503,
  9.873909240696694,
  10.106627003236781,
  10.342513269534024,
  10.58158024687427,
  10.8238400726681,
  11.069304815507364,
  11.317986476196008,
  11.569896988756009,
  11.825048221409341,
  12.083451977536606,
  12.345119996613247,
  12.610063955123938,
  12.878295467455942,
  13.149826086772048,
  13.42466730586372,
  13.702830557985108,
  13.984327217668513,
  14.269168601521828,
  14.55736596900856,
  14.848930523210871,
  15.143873411576273,
  15.44220572664832,
  15.743938506781891,
  16.04908273684337,
  16.35764934889634,
  16.66964922287304,
  16.985093187232053,
  17.30399201960269,
  17.62635644741625,
  17.95219714852476,
  18.281524751807332,
  18.614349837764564,
  18.95068293910138,
  19.290534541298456,
  19.633915083172692,
  19.98083495742689,
  20.331304511189067,
  20.685334046541502,
  21.042933821039977,
  21.404114048223256,
  21.76888489811322,
  22.137256497705877,
  22.50923893145328,
  22.884842241736916,
  23.264076429332462,
  23.6469514538663,
  24.033477234264016,
  24.42366364919083,
  24.817520537484558,
  25.21505769858089,
  25.61628489293138,
  26.021211842414342,
  26.429848230738664,
  26.842203703840827,
  27.258287870275353,
  27.678110301598522,
  28.10168053274597,
  28.529008062403893,
  28.96010235337422,
  29.39497283293396,
  29.83362889318845,
  30.276079891419332,
  30.722335150426627,
  31.172403958865512,
  31.62629557157785,
  32.08401920991837,
  32.54558406207592,
  33.010999283389665,
  33.4802739966603,
  33.953417292456834,
  34.430438229418264,
  34.911345834551085,
  35.39614910352207,
  35.88485700094671,
  36.37747846067349,
  36.87402238606382,
  37.37449765026789,
  37.87891309649659,
  38.38727753828926,
  38.89959975977785,
  39.41588851594697,
  39.93615253289054,
  40.460400508064545,
  40.98864111053629,
  41.520882981230194,
  42.05713473317016,
  42.597404951718396,
  43.141702194811224,
  43.6900349931913,
  44.24241185063697,
  44.798841244188324,
  45.35933162437017,
  45.92389141541209,
  46.49252901546552,
  47.065252796817916,
  47.64207110610409,
  48.22299226451468,
  48.808024568002054,
  49.3971762874833,
  49.9904556690408,
  50.587870934119984,
  51.189430279724725,
  51.79514187861014,
  52.40501387947288,
  53.0190544071392,
  53.637271562750364,
  54.259673423945976,
  54.88626804504493,
  55.517063457223934,
  56.15206766869424,
  56.79128866487574,
  57.43473440856916,
  58.08241284012621,
  58.734331877617365,
  59.39049941699807,
  60.05092333227251,
  60.715611475655585,
  61.38457167773311,
  62.057811747619894,
  62.7353394731159,
  63.417162620860914,
  64.10328893648692,
  64.79372614476921,
  65.48848194977529,
  66.18756403501224,
  66.89098006357258,
  67.59873767827808,
  68.31084450182222,
  69.02730813691093,
  69.74813616640164,
  70.47333615344107,
  71.20291564160104,
  71.93688215501312,
  72.67524319850172,
  73.41800625771542,
  74.16517879925733,
  74.9167682708136,
  75.67278210128072,
  76.43322770089146,
  77.1981124613393,
  77.96744375590167,
  78.74122893956174,
  79.51947534912904,
  80.30219030335869,
  81.08938110306934,
  81.88105503125999,
  82.67721935322541,
  83.4778813166706,
  84.28304815182372,
  85.09272707154808,
  85.90692527145302,
  86.72564993000343,
  87.54890820862819,
  88.3767072518277,
  89.2090541872801,
  90.04595612594655,
  90.88742016217518,
  91.73345337380438,
  92.58406282226491,
  93.43925555268066,
  94.29903859396902,
  95.16341895893969,
  96.03240364439274,
  96.9059996312159,
  97.78421388448044,
  98.6670533535366,
  99.55452497210776
];

// ../../../../../../sheet/node_modules/@material/material-color-utilities/hct/hct.js
var Hct = class _Hct {
  static from(hue, chroma, tone) {
    return new _Hct(HctSolver.solveToInt(hue, chroma, tone));
  }
  /**
   * @param argb ARGB representation of a color.
   * @return HCT representation of a color in default viewing conditions
   */
  static fromInt(argb) {
    return new _Hct(argb);
  }
  toInt() {
    return this.argb;
  }
  /**
   * A number, in degrees, representing ex. red, orange, yellow, etc.
   * Ranges from 0 <= hue < 360.
   */
  get hue() {
    return this.internalHue;
  }
  /**
   * @param newHue 0 <= newHue < 360; invalid values are corrected.
   * Chroma may decrease because chroma has a different maximum for any given
   * hue and tone.
   */
  set hue(newHue) {
    this.setInternalState(HctSolver.solveToInt(newHue, this.internalChroma, this.internalTone));
  }
  get chroma() {
    return this.internalChroma;
  }
  /**
   * @param newChroma 0 <= newChroma < ?
   * Chroma may decrease because chroma has a different maximum for any given
   * hue and tone.
   */
  set chroma(newChroma) {
    this.setInternalState(HctSolver.solveToInt(this.internalHue, newChroma, this.internalTone));
  }
  /** Lightness. Ranges from 0 to 100. */
  get tone() {
    return this.internalTone;
  }
  /**
   * @param newTone 0 <= newTone <= 100; invalid valids are corrected.
   * Chroma may decrease because chroma has a different maximum for any given
   * hue and tone.
   */
  set tone(newTone) {
    this.setInternalState(HctSolver.solveToInt(this.internalHue, this.internalChroma, newTone));
  }
  constructor(argb) {
    this.argb = argb;
    const cam = Cam16.fromInt(argb);
    this.internalHue = cam.hue;
    this.internalChroma = cam.chroma;
    this.internalTone = lstarFromArgb(argb);
    this.argb = argb;
  }
  setInternalState(argb) {
    const cam = Cam16.fromInt(argb);
    this.internalHue = cam.hue;
    this.internalChroma = cam.chroma;
    this.internalTone = lstarFromArgb(argb);
    this.argb = argb;
  }
  /**
   * Translates a color into different [ViewingConditions].
   *
   * Colors change appearance. They look different with lights on versus off,
   * the same color, as in hex code, on white looks different when on black.
   * This is called color relativity, most famously explicated by Josef Albers
   * in Interaction of Color.
   *
   * In color science, color appearance models can account for this and
   * calculate the appearance of a color in different settings. HCT is based on
   * CAM16, a color appearance model, and uses it to make these calculations.
   *
   * See [ViewingConditions.make] for parameters affecting color appearance.
   */
  inViewingConditions(vc) {
    const cam = Cam16.fromInt(this.toInt());
    const viewedInVc = cam.xyzInViewingConditions(vc);
    const recastInVc = Cam16.fromXyzInViewingConditions(viewedInVc[0], viewedInVc[1], viewedInVc[2], ViewingConditions.make());
    const recastHct = _Hct.from(recastInVc.hue, recastInVc.chroma, lstarFromY(viewedInVc[1]));
    return recastHct;
  }
};

// ../../../../../../sheet/node_modules/@material/material-color-utilities/contrast/contrast.js
var Contrast = class _Contrast {
  /**
   * Returns a contrast ratio, which ranges from 1 to 21.
   *
   * @param toneA Tone between 0 and 100. Values outside will be clamped.
   * @param toneB Tone between 0 and 100. Values outside will be clamped.
   */
  static ratioOfTones(toneA, toneB) {
    toneA = clampDouble(0, 100, toneA);
    toneB = clampDouble(0, 100, toneB);
    return _Contrast.ratioOfYs(yFromLstar(toneA), yFromLstar(toneB));
  }
  static ratioOfYs(y1, y2) {
    const lighter = y1 > y2 ? y1 : y2;
    const darker = lighter === y2 ? y1 : y2;
    return (lighter + 5) / (darker + 5);
  }
  /**
   * Returns a tone >= tone parameter that ensures ratio parameter.
   * Return value is between 0 and 100.
   * Returns -1 if ratio cannot be achieved with tone parameter.
   *
   * @param tone Tone return value must contrast with.
   * Range is 0 to 100. Invalid values will result in -1 being returned.
   * @param ratio Contrast ratio of return value and tone.
   * Range is 1 to 21, invalid values have undefined behavior.
   */
  static lighter(tone, ratio) {
    if (tone < 0 || tone > 100) {
      return -1;
    }
    const darkY = yFromLstar(tone);
    const lightY = ratio * (darkY + 5) - 5;
    const realContrast = _Contrast.ratioOfYs(lightY, darkY);
    const delta = Math.abs(realContrast - ratio);
    if (realContrast < ratio && delta > 0.04) {
      return -1;
    }
    const returnValue = lstarFromY(lightY) + 0.4;
    if (returnValue < 0 || returnValue > 100) {
      return -1;
    }
    return returnValue;
  }
  /**
   * Returns a tone <= tone parameter that ensures ratio parameter.
   * Return value is between 0 and 100.
   * Returns -1 if ratio cannot be achieved with tone parameter.
   *
   * @param tone Tone return value must contrast with.
   * Range is 0 to 100. Invalid values will result in -1 being returned.
   * @param ratio Contrast ratio of return value and tone.
   * Range is 1 to 21, invalid values have undefined behavior.
   */
  static darker(tone, ratio) {
    if (tone < 0 || tone > 100) {
      return -1;
    }
    const lightY = yFromLstar(tone);
    const darkY = (lightY + 5) / ratio - 5;
    const realContrast = _Contrast.ratioOfYs(lightY, darkY);
    const delta = Math.abs(realContrast - ratio);
    if (realContrast < ratio && delta > 0.04) {
      return -1;
    }
    const returnValue = lstarFromY(darkY) - 0.4;
    if (returnValue < 0 || returnValue > 100) {
      return -1;
    }
    return returnValue;
  }
  /**
   * Returns a tone >= tone parameter that ensures ratio parameter.
   * Return value is between 0 and 100.
   * Returns 100 if ratio cannot be achieved with tone parameter.
   *
   * This method is unsafe because the returned value is guaranteed to be in
   * bounds for tone, i.e. between 0 and 100. However, that value may not reach
   * the ratio with tone. For example, there is no color lighter than T100.
   *
   * @param tone Tone return value must contrast with.
   * Range is 0 to 100. Invalid values will result in 100 being returned.
   * @param ratio Desired contrast ratio of return value and tone parameter.
   * Range is 1 to 21, invalid values have undefined behavior.
   */
  static lighterUnsafe(tone, ratio) {
    const lighterSafe = _Contrast.lighter(tone, ratio);
    return lighterSafe < 0 ? 100 : lighterSafe;
  }
  /**
   * Returns a tone >= tone parameter that ensures ratio parameter.
   * Return value is between 0 and 100.
   * Returns 100 if ratio cannot be achieved with tone parameter.
   *
   * This method is unsafe because the returned value is guaranteed to be in
   * bounds for tone, i.e. between 0 and 100. However, that value may not reach
   * the [ratio with [tone]. For example, there is no color darker than T0.
   *
   * @param tone Tone return value must contrast with.
   * Range is 0 to 100. Invalid values will result in 0 being returned.
   * @param ratio Desired contrast ratio of return value and tone parameter.
   * Range is 1 to 21, invalid values have undefined behavior.
   */
  static darkerUnsafe(tone, ratio) {
    const darkerSafe = _Contrast.darker(tone, ratio);
    return darkerSafe < 0 ? 0 : darkerSafe;
  }
};

// ../../../../../../sheet/node_modules/@material/material-color-utilities/dislike/dislike_analyzer.js
var DislikeAnalyzer = class _DislikeAnalyzer {
  /**
   * Returns true if a color is disliked.
   *
   * @param hct A color to be judged.
   * @return Whether the color is disliked.
   *
   * Disliked is defined as a dark yellow-green that is not neutral.
   */
  static isDisliked(hct) {
    const huePasses = Math.round(hct.hue) >= 90 && Math.round(hct.hue) <= 111;
    const chromaPasses = Math.round(hct.chroma) > 16;
    const tonePasses = Math.round(hct.tone) < 65;
    return huePasses && chromaPasses && tonePasses;
  }
  /**
   * If a color is disliked, lighten it to make it likable.
   *
   * @param hct A color to be judged.
   * @return A new color if the original color is disliked, or the original
   *   color if it is acceptable.
   */
  static fixIfDisliked(hct) {
    if (_DislikeAnalyzer.isDisliked(hct)) {
      return Hct.from(hct.hue, hct.chroma, 70);
    }
    return hct;
  }
};

// ../../../../../../sheet/node_modules/@material/material-color-utilities/dynamiccolor/dynamic_color.js
var DynamicColor = class _DynamicColor {
  /**
   * Create a DynamicColor defined by a TonalPalette and HCT tone.
   *
   * @param args Functions with DynamicScheme as input. Must provide a palette
   * and tone. May provide a background DynamicColor and ToneDeltaConstraint.
   */
  static fromPalette(args) {
    return new _DynamicColor(args.name ?? "", args.palette, args.tone, args.isBackground ?? false, args.background, args.secondBackground, args.contrastCurve, args.toneDeltaPair);
  }
  /**
   * The base constructor for DynamicColor.
   *
   * _Strongly_ prefer using one of the convenience constructors. This class is
   * arguably too flexible to ensure it can support any scenario. Functional
   * arguments allow  overriding without risks that come with subclasses.
   *
   * For example, the default behavior of adjust tone at max contrast
   * to be at a 7.0 ratio with its background is principled and
   * matches accessibility guidance. That does not mean it's the desired
   * approach for _every_ design system, and every color pairing,
   * always, in every case.
   *
   * @param name The name of the dynamic color. Defaults to empty.
   * @param palette Function that provides a TonalPalette given
   * DynamicScheme. A TonalPalette is defined by a hue and chroma, so this
   * replaces the need to specify hue/chroma. By providing a tonal palette, when
   * contrast adjustments are made, intended chroma can be preserved.
   * @param tone Function that provides a tone, given a DynamicScheme.
   * @param isBackground Whether this dynamic color is a background, with
   * some other color as the foreground. Defaults to false.
   * @param background The background of the dynamic color (as a function of a
   *     `DynamicScheme`), if it exists.
   * @param secondBackground A second background of the dynamic color (as a
   *     function of a `DynamicScheme`), if it
   * exists.
   * @param contrastCurve A `ContrastCurve` object specifying how its contrast
   * against its background should behave in various contrast levels options.
   * @param toneDeltaPair A `ToneDeltaPair` object specifying a tone delta
   * constraint between two colors. One of them must be the color being
   * constructed.
   */
  constructor(name, palette, tone, isBackground, background, secondBackground, contrastCurve, toneDeltaPair) {
    this.name = name;
    this.palette = palette;
    this.tone = tone;
    this.isBackground = isBackground;
    this.background = background;
    this.secondBackground = secondBackground;
    this.contrastCurve = contrastCurve;
    this.toneDeltaPair = toneDeltaPair;
    this.hctCache = /* @__PURE__ */ new Map();
    if (!background && secondBackground) {
      throw new Error(`Color ${name} has secondBackgrounddefined, but background is not defined.`);
    }
    if (!background && contrastCurve) {
      throw new Error(`Color ${name} has contrastCurvedefined, but background is not defined.`);
    }
    if (background && !contrastCurve) {
      throw new Error(`Color ${name} has backgrounddefined, but contrastCurve is not defined.`);
    }
  }
  /**
   * Return a ARGB integer (i.e. a hex code).
   *
   * @param scheme Defines the conditions of the user interface, for example,
   * whether or not it is dark mode or light mode, and what the desired
   * contrast level is.
   */
  getArgb(scheme) {
    return this.getHct(scheme).toInt();
  }
  /**
   * Return a color, expressed in the HCT color space, that this
   * DynamicColor is under the conditions in scheme.
   *
   * @param scheme Defines the conditions of the user interface, for example,
   * whether or not it is dark mode or light mode, and what the desired
   * contrast level is.
   */
  getHct(scheme) {
    const cachedAnswer = this.hctCache.get(scheme);
    if (cachedAnswer != null) {
      return cachedAnswer;
    }
    const tone = this.getTone(scheme);
    const answer = this.palette(scheme).getHct(tone);
    if (this.hctCache.size > 4) {
      this.hctCache.clear();
    }
    this.hctCache.set(scheme, answer);
    return answer;
  }
  /**
   * Return a tone, T in the HCT color space, that this DynamicColor is under
   * the conditions in scheme.
   *
   * @param scheme Defines the conditions of the user interface, for example,
   * whether or not it is dark mode or light mode, and what the desired
   * contrast level is.
   */
  getTone(scheme) {
    const decreasingContrast = scheme.contrastLevel < 0;
    if (this.toneDeltaPair) {
      const toneDeltaPair = this.toneDeltaPair(scheme);
      const roleA = toneDeltaPair.roleA;
      const roleB = toneDeltaPair.roleB;
      const delta = toneDeltaPair.delta;
      const polarity = toneDeltaPair.polarity;
      const stayTogether = toneDeltaPair.stayTogether;
      const bg = this.background(scheme);
      const bgTone = bg.getTone(scheme);
      const aIsNearer = polarity === "nearer" || polarity === "lighter" && !scheme.isDark || polarity === "darker" && scheme.isDark;
      const nearer = aIsNearer ? roleA : roleB;
      const farther = aIsNearer ? roleB : roleA;
      const amNearer = this.name === nearer.name;
      const expansionDir = scheme.isDark ? 1 : -1;
      const nContrast = nearer.contrastCurve.get(scheme.contrastLevel);
      const fContrast = farther.contrastCurve.get(scheme.contrastLevel);
      const nInitialTone = nearer.tone(scheme);
      let nTone = Contrast.ratioOfTones(bgTone, nInitialTone) >= nContrast ? nInitialTone : _DynamicColor.foregroundTone(bgTone, nContrast);
      const fInitialTone = farther.tone(scheme);
      let fTone = Contrast.ratioOfTones(bgTone, fInitialTone) >= fContrast ? fInitialTone : _DynamicColor.foregroundTone(bgTone, fContrast);
      if (decreasingContrast) {
        nTone = _DynamicColor.foregroundTone(bgTone, nContrast);
        fTone = _DynamicColor.foregroundTone(bgTone, fContrast);
      }
      if ((fTone - nTone) * expansionDir >= delta) {
      } else {
        fTone = clampDouble(0, 100, nTone + delta * expansionDir);
        if ((fTone - nTone) * expansionDir >= delta) {
        } else {
          nTone = clampDouble(0, 100, fTone - delta * expansionDir);
        }
      }
      if (50 <= nTone && nTone < 60) {
        if (expansionDir > 0) {
          nTone = 60;
          fTone = Math.max(fTone, nTone + delta * expansionDir);
        } else {
          nTone = 49;
          fTone = Math.min(fTone, nTone + delta * expansionDir);
        }
      } else if (50 <= fTone && fTone < 60) {
        if (stayTogether) {
          if (expansionDir > 0) {
            nTone = 60;
            fTone = Math.max(fTone, nTone + delta * expansionDir);
          } else {
            nTone = 49;
            fTone = Math.min(fTone, nTone + delta * expansionDir);
          }
        } else {
          if (expansionDir > 0) {
            fTone = 60;
          } else {
            fTone = 49;
          }
        }
      }
      return amNearer ? nTone : fTone;
    } else {
      let answer = this.tone(scheme);
      if (this.background == null) {
        return answer;
      }
      const bgTone = this.background(scheme).getTone(scheme);
      const desiredRatio = this.contrastCurve.get(scheme.contrastLevel);
      if (Contrast.ratioOfTones(bgTone, answer) >= desiredRatio) {
      } else {
        answer = _DynamicColor.foregroundTone(bgTone, desiredRatio);
      }
      if (decreasingContrast) {
        answer = _DynamicColor.foregroundTone(bgTone, desiredRatio);
      }
      if (this.isBackground && 50 <= answer && answer < 60) {
        if (Contrast.ratioOfTones(49, bgTone) >= desiredRatio) {
          answer = 49;
        } else {
          answer = 60;
        }
      }
      if (this.secondBackground) {
        const [bg1, bg2] = [this.background, this.secondBackground];
        const [bgTone1, bgTone2] = [bg1(scheme).getTone(scheme), bg2(scheme).getTone(scheme)];
        const [upper, lower] = [Math.max(bgTone1, bgTone2), Math.min(bgTone1, bgTone2)];
        if (Contrast.ratioOfTones(upper, answer) >= desiredRatio && Contrast.ratioOfTones(lower, answer) >= desiredRatio) {
          return answer;
        }
        const lightOption = Contrast.lighter(upper, desiredRatio);
        const darkOption = Contrast.darker(lower, desiredRatio);
        const availables = [];
        if (lightOption !== -1)
          availables.push(lightOption);
        if (darkOption !== -1)
          availables.push(darkOption);
        const prefersLight = _DynamicColor.tonePrefersLightForeground(bgTone1) || _DynamicColor.tonePrefersLightForeground(bgTone2);
        if (prefersLight) {
          return lightOption < 0 ? 100 : lightOption;
        }
        if (availables.length === 1) {
          return availables[0];
        }
        return darkOption < 0 ? 0 : darkOption;
      }
      return answer;
    }
  }
  /**
   * Given a background tone, find a foreground tone, while ensuring they reach
   * a contrast ratio that is as close to [ratio] as possible.
   *
   * @param bgTone Tone in HCT. Range is 0 to 100, undefined behavior when it
   *     falls outside that range.
   * @param ratio The contrast ratio desired between bgTone and the return
   *     value.
   */
  static foregroundTone(bgTone, ratio) {
    const lighterTone = Contrast.lighterUnsafe(bgTone, ratio);
    const darkerTone = Contrast.darkerUnsafe(bgTone, ratio);
    const lighterRatio = Contrast.ratioOfTones(lighterTone, bgTone);
    const darkerRatio = Contrast.ratioOfTones(darkerTone, bgTone);
    const preferLighter = _DynamicColor.tonePrefersLightForeground(bgTone);
    if (preferLighter) {
      const negligibleDifference = Math.abs(lighterRatio - darkerRatio) < 0.1 && lighterRatio < ratio && darkerRatio < ratio;
      return lighterRatio >= ratio || lighterRatio >= darkerRatio || negligibleDifference ? lighterTone : darkerTone;
    } else {
      return darkerRatio >= ratio || darkerRatio >= lighterRatio ? darkerTone : lighterTone;
    }
  }
  /**
   * Returns whether [tone] prefers a light foreground.
   *
   * People prefer white foregrounds on ~T60-70. Observed over time, and also
   * by Andrew Somers during research for APCA.
   *
   * T60 used as to create the smallest discontinuity possible when skipping
   * down to T49 in order to ensure light foregrounds.
   * Since `tertiaryContainer` in dark monochrome scheme requires a tone of
   * 60, it should not be adjusted. Therefore, 60 is excluded here.
   */
  static tonePrefersLightForeground(tone) {
    return Math.round(tone) < 60;
  }
  /**
   * Returns whether [tone] can reach a contrast ratio of 4.5 with a lighter
   * color.
   */
  static toneAllowsLightForeground(tone) {
    return Math.round(tone) <= 49;
  }
  /**
   * Adjust a tone such that white has 4.5 contrast, if the tone is
   * reasonably close to supporting it.
   */
  static enableLightForeground(tone) {
    if (_DynamicColor.tonePrefersLightForeground(tone) && !_DynamicColor.toneAllowsLightForeground(tone)) {
      return 49;
    }
    return tone;
  }
};

// ../../../../../../sheet/node_modules/@material/material-color-utilities/palettes/tonal_palette.js
var TonalPalette = class _TonalPalette {
  /**
   * @param argb ARGB representation of a color
   * @return Tones matching that color's hue and chroma.
   */
  static fromInt(argb) {
    const hct = Hct.fromInt(argb);
    return _TonalPalette.fromHct(hct);
  }
  /**
   * @param hct Hct
   * @return Tones matching that color's hue and chroma.
   */
  static fromHct(hct) {
    return new _TonalPalette(hct.hue, hct.chroma, hct);
  }
  /**
   * @param hue HCT hue
   * @param chroma HCT chroma
   * @return Tones matching hue and chroma.
   */
  static fromHueAndChroma(hue, chroma) {
    const keyColor = new KeyColor(hue, chroma).create();
    return new _TonalPalette(hue, chroma, keyColor);
  }
  constructor(hue, chroma, keyColor) {
    this.hue = hue;
    this.chroma = chroma;
    this.keyColor = keyColor;
    this.cache = /* @__PURE__ */ new Map();
  }
  /**
   * @param tone HCT tone, measured from 0 to 100.
   * @return ARGB representation of a color with that tone.
   */
  tone(tone) {
    let argb = this.cache.get(tone);
    if (argb === void 0) {
      argb = Hct.from(this.hue, this.chroma, tone).toInt();
      this.cache.set(tone, argb);
    }
    return argb;
  }
  /**
   * @param tone HCT tone.
   * @return HCT representation of a color with that tone.
   */
  getHct(tone) {
    return Hct.fromInt(this.tone(tone));
  }
};
var KeyColor = class {
  constructor(hue, requestedChroma) {
    this.hue = hue;
    this.requestedChroma = requestedChroma;
    this.chromaCache = /* @__PURE__ */ new Map();
    this.maxChromaValue = 200;
  }
  /**
   * Creates a key color from a [hue] and a [chroma].
   * The key color is the first tone, starting from T50, matching the given hue
   * and chroma.
   *
   * @return Key color [Hct]
   */
  create() {
    const pivotTone = 50;
    const toneStepSize = 1;
    const epsilon = 0.01;
    let lowerTone = 0;
    let upperTone = 100;
    while (lowerTone < upperTone) {
      const midTone = Math.floor((lowerTone + upperTone) / 2);
      const isAscending = this.maxChroma(midTone) < this.maxChroma(midTone + toneStepSize);
      const sufficientChroma = this.maxChroma(midTone) >= this.requestedChroma - epsilon;
      if (sufficientChroma) {
        if (Math.abs(lowerTone - pivotTone) < Math.abs(upperTone - pivotTone)) {
          upperTone = midTone;
        } else {
          if (lowerTone === midTone) {
            return Hct.from(this.hue, this.requestedChroma, lowerTone);
          }
          lowerTone = midTone;
        }
      } else {
        if (isAscending) {
          lowerTone = midTone + toneStepSize;
        } else {
          upperTone = midTone;
        }
      }
    }
    return Hct.from(this.hue, this.requestedChroma, lowerTone);
  }
  // Find the maximum chroma for a given tone
  maxChroma(tone) {
    if (this.chromaCache.has(tone)) {
      return this.chromaCache.get(tone);
    }
    const chroma = Hct.from(this.hue, this.maxChromaValue, tone).chroma;
    this.chromaCache.set(tone, chroma);
    return chroma;
  }
};

// ../../../../../../sheet/node_modules/@material/material-color-utilities/dynamiccolor/contrast_curve.js
var ContrastCurve = class {
  /**
   * Creates a `ContrastCurve` object.
   *
   * @param low Value for contrast level -1.0
   * @param normal Value for contrast level 0.0
   * @param medium Value for contrast level 0.5
   * @param high Value for contrast level 1.0
   */
  constructor(low, normal, medium, high) {
    this.low = low;
    this.normal = normal;
    this.medium = medium;
    this.high = high;
  }
  /**
   * Returns the value at a given contrast level.
   *
   * @param contrastLevel The contrast level. 0.0 is the default (normal); -1.0
   *     is the lowest; 1.0 is the highest.
   * @return The value. For contrast ratios, a number between 1.0 and 21.0.
   */
  get(contrastLevel) {
    if (contrastLevel <= -1) {
      return this.low;
    } else if (contrastLevel < 0) {
      return lerp(this.low, this.normal, (contrastLevel - -1) / 1);
    } else if (contrastLevel < 0.5) {
      return lerp(this.normal, this.medium, (contrastLevel - 0) / 0.5);
    } else if (contrastLevel < 1) {
      return lerp(this.medium, this.high, (contrastLevel - 0.5) / 0.5);
    } else {
      return this.high;
    }
  }
};

// ../../../../../../sheet/node_modules/@material/material-color-utilities/dynamiccolor/tone_delta_pair.js
var ToneDeltaPair = class {
  /**
   * Documents a constraint in tone distance between two DynamicColors.
   *
   * The polarity is an adjective that describes "A", compared to "B".
   *
   * For instance, ToneDeltaPair(A, B, 15, 'darker', stayTogether) states that
   * A's tone should be at least 15 darker than B's.
   *
   * 'nearer' and 'farther' describes closeness to the surface roles. For
   * instance, ToneDeltaPair(A, B, 10, 'nearer', stayTogether) states that A
   * should be 10 lighter than B in light mode, and 10 darker than B in dark
   * mode.
   *
   * @param roleA The first role in a pair.
   * @param roleB The second role in a pair.
   * @param delta Required difference between tones. Absolute value, negative
   * values have undefined behavior.
   * @param polarity The relative relation between tones of roleA and roleB,
   * as described above.
   * @param stayTogether Whether these two roles should stay on the same side of
   * the "awkward zone" (T50-59). This is necessary for certain cases where
   * one role has two backgrounds.
   */
  constructor(roleA, roleB, delta, polarity, stayTogether) {
    this.roleA = roleA;
    this.roleB = roleB;
    this.delta = delta;
    this.polarity = polarity;
    this.stayTogether = stayTogether;
  }
};

// ../../../../../../sheet/node_modules/@material/material-color-utilities/dynamiccolor/variant.js
var Variant;
(function(Variant2) {
  Variant2[Variant2["MONOCHROME"] = 0] = "MONOCHROME";
  Variant2[Variant2["NEUTRAL"] = 1] = "NEUTRAL";
  Variant2[Variant2["TONAL_SPOT"] = 2] = "TONAL_SPOT";
  Variant2[Variant2["VIBRANT"] = 3] = "VIBRANT";
  Variant2[Variant2["EXPRESSIVE"] = 4] = "EXPRESSIVE";
  Variant2[Variant2["FIDELITY"] = 5] = "FIDELITY";
  Variant2[Variant2["CONTENT"] = 6] = "CONTENT";
  Variant2[Variant2["RAINBOW"] = 7] = "RAINBOW";
  Variant2[Variant2["FRUIT_SALAD"] = 8] = "FRUIT_SALAD";
})(Variant || (Variant = {}));

// ../../../../../../sheet/node_modules/@material/material-color-utilities/dynamiccolor/material_dynamic_colors.js
function isFidelity(scheme) {
  return scheme.variant === Variant.FIDELITY || scheme.variant === Variant.CONTENT;
}
function isMonochrome(scheme) {
  return scheme.variant === Variant.MONOCHROME;
}
function findDesiredChromaByTone(hue, chroma, tone, byDecreasingTone) {
  let answer = tone;
  let closestToChroma = Hct.from(hue, chroma, tone);
  if (closestToChroma.chroma < chroma) {
    let chromaPeak = closestToChroma.chroma;
    while (closestToChroma.chroma < chroma) {
      answer += byDecreasingTone ? -1 : 1;
      const potentialSolution = Hct.from(hue, chroma, answer);
      if (chromaPeak > potentialSolution.chroma) {
        break;
      }
      if (Math.abs(potentialSolution.chroma - chroma) < 0.4) {
        break;
      }
      const potentialDelta = Math.abs(potentialSolution.chroma - chroma);
      const currentDelta = Math.abs(closestToChroma.chroma - chroma);
      if (potentialDelta < currentDelta) {
        closestToChroma = potentialSolution;
      }
      chromaPeak = Math.max(chromaPeak, potentialSolution.chroma);
    }
  }
  return answer;
}
var MaterialDynamicColors = class _MaterialDynamicColors {
  static highestSurface(s) {
    return s.isDark ? _MaterialDynamicColors.surfaceBright : _MaterialDynamicColors.surfaceDim;
  }
};
MaterialDynamicColors.contentAccentToneDelta = 15;
MaterialDynamicColors.primaryPaletteKeyColor = DynamicColor.fromPalette({
  name: "primary_palette_key_color",
  palette: (s) => s.primaryPalette,
  tone: (s) => s.primaryPalette.keyColor.tone
});
MaterialDynamicColors.secondaryPaletteKeyColor = DynamicColor.fromPalette({
  name: "secondary_palette_key_color",
  palette: (s) => s.secondaryPalette,
  tone: (s) => s.secondaryPalette.keyColor.tone
});
MaterialDynamicColors.tertiaryPaletteKeyColor = DynamicColor.fromPalette({
  name: "tertiary_palette_key_color",
  palette: (s) => s.tertiaryPalette,
  tone: (s) => s.tertiaryPalette.keyColor.tone
});
MaterialDynamicColors.neutralPaletteKeyColor = DynamicColor.fromPalette({
  name: "neutral_palette_key_color",
  palette: (s) => s.neutralPalette,
  tone: (s) => s.neutralPalette.keyColor.tone
});
MaterialDynamicColors.neutralVariantPaletteKeyColor = DynamicColor.fromPalette({
  name: "neutral_variant_palette_key_color",
  palette: (s) => s.neutralVariantPalette,
  tone: (s) => s.neutralVariantPalette.keyColor.tone
});
MaterialDynamicColors.background = DynamicColor.fromPalette({
  name: "background",
  palette: (s) => s.neutralPalette,
  tone: (s) => s.isDark ? 6 : 98,
  isBackground: true
});
MaterialDynamicColors.onBackground = DynamicColor.fromPalette({
  name: "on_background",
  palette: (s) => s.neutralPalette,
  tone: (s) => s.isDark ? 90 : 10,
  background: (s) => MaterialDynamicColors.background,
  contrastCurve: new ContrastCurve(3, 3, 4.5, 7)
});
MaterialDynamicColors.surface = DynamicColor.fromPalette({
  name: "surface",
  palette: (s) => s.neutralPalette,
  tone: (s) => s.isDark ? 6 : 98,
  isBackground: true
});
MaterialDynamicColors.surfaceDim = DynamicColor.fromPalette({
  name: "surface_dim",
  palette: (s) => s.neutralPalette,
  tone: (s) => s.isDark ? 6 : new ContrastCurve(87, 87, 80, 75).get(s.contrastLevel),
  isBackground: true
});
MaterialDynamicColors.surfaceBright = DynamicColor.fromPalette({
  name: "surface_bright",
  palette: (s) => s.neutralPalette,
  tone: (s) => s.isDark ? new ContrastCurve(24, 24, 29, 34).get(s.contrastLevel) : 98,
  isBackground: true
});
MaterialDynamicColors.surfaceContainerLowest = DynamicColor.fromPalette({
  name: "surface_container_lowest",
  palette: (s) => s.neutralPalette,
  tone: (s) => s.isDark ? new ContrastCurve(4, 4, 2, 0).get(s.contrastLevel) : 100,
  isBackground: true
});
MaterialDynamicColors.surfaceContainerLow = DynamicColor.fromPalette({
  name: "surface_container_low",
  palette: (s) => s.neutralPalette,
  tone: (s) => s.isDark ? new ContrastCurve(10, 10, 11, 12).get(s.contrastLevel) : new ContrastCurve(96, 96, 96, 95).get(s.contrastLevel),
  isBackground: true
});
MaterialDynamicColors.surfaceContainer = DynamicColor.fromPalette({
  name: "surface_container",
  palette: (s) => s.neutralPalette,
  tone: (s) => s.isDark ? new ContrastCurve(12, 12, 16, 20).get(s.contrastLevel) : new ContrastCurve(94, 94, 92, 90).get(s.contrastLevel),
  isBackground: true
});
MaterialDynamicColors.surfaceContainerHigh = DynamicColor.fromPalette({
  name: "surface_container_high",
  palette: (s) => s.neutralPalette,
  tone: (s) => s.isDark ? new ContrastCurve(17, 17, 21, 25).get(s.contrastLevel) : new ContrastCurve(92, 92, 88, 85).get(s.contrastLevel),
  isBackground: true
});
MaterialDynamicColors.surfaceContainerHighest = DynamicColor.fromPalette({
  name: "surface_container_highest",
  palette: (s) => s.neutralPalette,
  tone: (s) => s.isDark ? new ContrastCurve(22, 22, 26, 30).get(s.contrastLevel) : new ContrastCurve(90, 90, 84, 80).get(s.contrastLevel),
  isBackground: true
});
MaterialDynamicColors.onSurface = DynamicColor.fromPalette({
  name: "on_surface",
  palette: (s) => s.neutralPalette,
  tone: (s) => s.isDark ? 90 : 10,
  background: (s) => MaterialDynamicColors.highestSurface(s),
  contrastCurve: new ContrastCurve(4.5, 7, 11, 21)
});
MaterialDynamicColors.surfaceVariant = DynamicColor.fromPalette({
  name: "surface_variant",
  palette: (s) => s.neutralVariantPalette,
  tone: (s) => s.isDark ? 30 : 90,
  isBackground: true
});
MaterialDynamicColors.onSurfaceVariant = DynamicColor.fromPalette({
  name: "on_surface_variant",
  palette: (s) => s.neutralVariantPalette,
  tone: (s) => s.isDark ? 80 : 30,
  background: (s) => MaterialDynamicColors.highestSurface(s),
  contrastCurve: new ContrastCurve(3, 4.5, 7, 11)
});
MaterialDynamicColors.inverseSurface = DynamicColor.fromPalette({
  name: "inverse_surface",
  palette: (s) => s.neutralPalette,
  tone: (s) => s.isDark ? 90 : 20
});
MaterialDynamicColors.inverseOnSurface = DynamicColor.fromPalette({
  name: "inverse_on_surface",
  palette: (s) => s.neutralPalette,
  tone: (s) => s.isDark ? 20 : 95,
  background: (s) => MaterialDynamicColors.inverseSurface,
  contrastCurve: new ContrastCurve(4.5, 7, 11, 21)
});
MaterialDynamicColors.outline = DynamicColor.fromPalette({
  name: "outline",
  palette: (s) => s.neutralVariantPalette,
  tone: (s) => s.isDark ? 60 : 50,
  background: (s) => MaterialDynamicColors.highestSurface(s),
  contrastCurve: new ContrastCurve(1.5, 3, 4.5, 7)
});
MaterialDynamicColors.outlineVariant = DynamicColor.fromPalette({
  name: "outline_variant",
  palette: (s) => s.neutralVariantPalette,
  tone: (s) => s.isDark ? 30 : 80,
  background: (s) => MaterialDynamicColors.highestSurface(s),
  contrastCurve: new ContrastCurve(1, 1, 3, 4.5)
});
MaterialDynamicColors.shadow = DynamicColor.fromPalette({
  name: "shadow",
  palette: (s) => s.neutralPalette,
  tone: (s) => 0
});
MaterialDynamicColors.scrim = DynamicColor.fromPalette({
  name: "scrim",
  palette: (s) => s.neutralPalette,
  tone: (s) => 0
});
MaterialDynamicColors.surfaceTint = DynamicColor.fromPalette({
  name: "surface_tint",
  palette: (s) => s.primaryPalette,
  tone: (s) => s.isDark ? 80 : 40,
  isBackground: true
});
MaterialDynamicColors.primary = DynamicColor.fromPalette({
  name: "primary",
  palette: (s) => s.primaryPalette,
  tone: (s) => {
    if (isMonochrome(s)) {
      return s.isDark ? 100 : 0;
    }
    return s.isDark ? 80 : 40;
  },
  isBackground: true,
  background: (s) => MaterialDynamicColors.highestSurface(s),
  contrastCurve: new ContrastCurve(3, 4.5, 7, 7),
  toneDeltaPair: (s) => new ToneDeltaPair(MaterialDynamicColors.primaryContainer, MaterialDynamicColors.primary, 10, "nearer", false)
});
MaterialDynamicColors.onPrimary = DynamicColor.fromPalette({
  name: "on_primary",
  palette: (s) => s.primaryPalette,
  tone: (s) => {
    if (isMonochrome(s)) {
      return s.isDark ? 10 : 90;
    }
    return s.isDark ? 20 : 100;
  },
  background: (s) => MaterialDynamicColors.primary,
  contrastCurve: new ContrastCurve(4.5, 7, 11, 21)
});
MaterialDynamicColors.primaryContainer = DynamicColor.fromPalette({
  name: "primary_container",
  palette: (s) => s.primaryPalette,
  tone: (s) => {
    if (isFidelity(s)) {
      return s.sourceColorHct.tone;
    }
    if (isMonochrome(s)) {
      return s.isDark ? 85 : 25;
    }
    return s.isDark ? 30 : 90;
  },
  isBackground: true,
  background: (s) => MaterialDynamicColors.highestSurface(s),
  contrastCurve: new ContrastCurve(1, 1, 3, 4.5),
  toneDeltaPair: (s) => new ToneDeltaPair(MaterialDynamicColors.primaryContainer, MaterialDynamicColors.primary, 10, "nearer", false)
});
MaterialDynamicColors.onPrimaryContainer = DynamicColor.fromPalette({
  name: "on_primary_container",
  palette: (s) => s.primaryPalette,
  tone: (s) => {
    if (isFidelity(s)) {
      return DynamicColor.foregroundTone(MaterialDynamicColors.primaryContainer.tone(s), 4.5);
    }
    if (isMonochrome(s)) {
      return s.isDark ? 0 : 100;
    }
    return s.isDark ? 90 : 30;
  },
  background: (s) => MaterialDynamicColors.primaryContainer,
  contrastCurve: new ContrastCurve(3, 4.5, 7, 11)
});
MaterialDynamicColors.inversePrimary = DynamicColor.fromPalette({
  name: "inverse_primary",
  palette: (s) => s.primaryPalette,
  tone: (s) => s.isDark ? 40 : 80,
  background: (s) => MaterialDynamicColors.inverseSurface,
  contrastCurve: new ContrastCurve(3, 4.5, 7, 7)
});
MaterialDynamicColors.secondary = DynamicColor.fromPalette({
  name: "secondary",
  palette: (s) => s.secondaryPalette,
  tone: (s) => s.isDark ? 80 : 40,
  isBackground: true,
  background: (s) => MaterialDynamicColors.highestSurface(s),
  contrastCurve: new ContrastCurve(3, 4.5, 7, 7),
  toneDeltaPair: (s) => new ToneDeltaPair(MaterialDynamicColors.secondaryContainer, MaterialDynamicColors.secondary, 10, "nearer", false)
});
MaterialDynamicColors.onSecondary = DynamicColor.fromPalette({
  name: "on_secondary",
  palette: (s) => s.secondaryPalette,
  tone: (s) => {
    if (isMonochrome(s)) {
      return s.isDark ? 10 : 100;
    } else {
      return s.isDark ? 20 : 100;
    }
  },
  background: (s) => MaterialDynamicColors.secondary,
  contrastCurve: new ContrastCurve(4.5, 7, 11, 21)
});
MaterialDynamicColors.secondaryContainer = DynamicColor.fromPalette({
  name: "secondary_container",
  palette: (s) => s.secondaryPalette,
  tone: (s) => {
    const initialTone = s.isDark ? 30 : 90;
    if (isMonochrome(s)) {
      return s.isDark ? 30 : 85;
    }
    if (!isFidelity(s)) {
      return initialTone;
    }
    return findDesiredChromaByTone(s.secondaryPalette.hue, s.secondaryPalette.chroma, initialTone, s.isDark ? false : true);
  },
  isBackground: true,
  background: (s) => MaterialDynamicColors.highestSurface(s),
  contrastCurve: new ContrastCurve(1, 1, 3, 4.5),
  toneDeltaPair: (s) => new ToneDeltaPair(MaterialDynamicColors.secondaryContainer, MaterialDynamicColors.secondary, 10, "nearer", false)
});
MaterialDynamicColors.onSecondaryContainer = DynamicColor.fromPalette({
  name: "on_secondary_container",
  palette: (s) => s.secondaryPalette,
  tone: (s) => {
    if (isMonochrome(s)) {
      return s.isDark ? 90 : 10;
    }
    if (!isFidelity(s)) {
      return s.isDark ? 90 : 30;
    }
    return DynamicColor.foregroundTone(MaterialDynamicColors.secondaryContainer.tone(s), 4.5);
  },
  background: (s) => MaterialDynamicColors.secondaryContainer,
  contrastCurve: new ContrastCurve(3, 4.5, 7, 11)
});
MaterialDynamicColors.tertiary = DynamicColor.fromPalette({
  name: "tertiary",
  palette: (s) => s.tertiaryPalette,
  tone: (s) => {
    if (isMonochrome(s)) {
      return s.isDark ? 90 : 25;
    }
    return s.isDark ? 80 : 40;
  },
  isBackground: true,
  background: (s) => MaterialDynamicColors.highestSurface(s),
  contrastCurve: new ContrastCurve(3, 4.5, 7, 7),
  toneDeltaPair: (s) => new ToneDeltaPair(MaterialDynamicColors.tertiaryContainer, MaterialDynamicColors.tertiary, 10, "nearer", false)
});
MaterialDynamicColors.onTertiary = DynamicColor.fromPalette({
  name: "on_tertiary",
  palette: (s) => s.tertiaryPalette,
  tone: (s) => {
    if (isMonochrome(s)) {
      return s.isDark ? 10 : 90;
    }
    return s.isDark ? 20 : 100;
  },
  background: (s) => MaterialDynamicColors.tertiary,
  contrastCurve: new ContrastCurve(4.5, 7, 11, 21)
});
MaterialDynamicColors.tertiaryContainer = DynamicColor.fromPalette({
  name: "tertiary_container",
  palette: (s) => s.tertiaryPalette,
  tone: (s) => {
    if (isMonochrome(s)) {
      return s.isDark ? 60 : 49;
    }
    if (!isFidelity(s)) {
      return s.isDark ? 30 : 90;
    }
    const proposedHct = s.tertiaryPalette.getHct(s.sourceColorHct.tone);
    return DislikeAnalyzer.fixIfDisliked(proposedHct).tone;
  },
  isBackground: true,
  background: (s) => MaterialDynamicColors.highestSurface(s),
  contrastCurve: new ContrastCurve(1, 1, 3, 4.5),
  toneDeltaPair: (s) => new ToneDeltaPair(MaterialDynamicColors.tertiaryContainer, MaterialDynamicColors.tertiary, 10, "nearer", false)
});
MaterialDynamicColors.onTertiaryContainer = DynamicColor.fromPalette({
  name: "on_tertiary_container",
  palette: (s) => s.tertiaryPalette,
  tone: (s) => {
    if (isMonochrome(s)) {
      return s.isDark ? 0 : 100;
    }
    if (!isFidelity(s)) {
      return s.isDark ? 90 : 30;
    }
    return DynamicColor.foregroundTone(MaterialDynamicColors.tertiaryContainer.tone(s), 4.5);
  },
  background: (s) => MaterialDynamicColors.tertiaryContainer,
  contrastCurve: new ContrastCurve(3, 4.5, 7, 11)
});
MaterialDynamicColors.error = DynamicColor.fromPalette({
  name: "error",
  palette: (s) => s.errorPalette,
  tone: (s) => s.isDark ? 80 : 40,
  isBackground: true,
  background: (s) => MaterialDynamicColors.highestSurface(s),
  contrastCurve: new ContrastCurve(3, 4.5, 7, 7),
  toneDeltaPair: (s) => new ToneDeltaPair(MaterialDynamicColors.errorContainer, MaterialDynamicColors.error, 10, "nearer", false)
});
MaterialDynamicColors.onError = DynamicColor.fromPalette({
  name: "on_error",
  palette: (s) => s.errorPalette,
  tone: (s) => s.isDark ? 20 : 100,
  background: (s) => MaterialDynamicColors.error,
  contrastCurve: new ContrastCurve(4.5, 7, 11, 21)
});
MaterialDynamicColors.errorContainer = DynamicColor.fromPalette({
  name: "error_container",
  palette: (s) => s.errorPalette,
  tone: (s) => s.isDark ? 30 : 90,
  isBackground: true,
  background: (s) => MaterialDynamicColors.highestSurface(s),
  contrastCurve: new ContrastCurve(1, 1, 3, 4.5),
  toneDeltaPair: (s) => new ToneDeltaPair(MaterialDynamicColors.errorContainer, MaterialDynamicColors.error, 10, "nearer", false)
});
MaterialDynamicColors.onErrorContainer = DynamicColor.fromPalette({
  name: "on_error_container",
  palette: (s) => s.errorPalette,
  tone: (s) => {
    if (isMonochrome(s)) {
      return s.isDark ? 90 : 10;
    }
    return s.isDark ? 90 : 30;
  },
  background: (s) => MaterialDynamicColors.errorContainer,
  contrastCurve: new ContrastCurve(3, 4.5, 7, 11)
});
MaterialDynamicColors.primaryFixed = DynamicColor.fromPalette({
  name: "primary_fixed",
  palette: (s) => s.primaryPalette,
  tone: (s) => isMonochrome(s) ? 40 : 90,
  isBackground: true,
  background: (s) => MaterialDynamicColors.highestSurface(s),
  contrastCurve: new ContrastCurve(1, 1, 3, 4.5),
  toneDeltaPair: (s) => new ToneDeltaPair(MaterialDynamicColors.primaryFixed, MaterialDynamicColors.primaryFixedDim, 10, "lighter", true)
});
MaterialDynamicColors.primaryFixedDim = DynamicColor.fromPalette({
  name: "primary_fixed_dim",
  palette: (s) => s.primaryPalette,
  tone: (s) => isMonochrome(s) ? 30 : 80,
  isBackground: true,
  background: (s) => MaterialDynamicColors.highestSurface(s),
  contrastCurve: new ContrastCurve(1, 1, 3, 4.5),
  toneDeltaPair: (s) => new ToneDeltaPair(MaterialDynamicColors.primaryFixed, MaterialDynamicColors.primaryFixedDim, 10, "lighter", true)
});
MaterialDynamicColors.onPrimaryFixed = DynamicColor.fromPalette({
  name: "on_primary_fixed",
  palette: (s) => s.primaryPalette,
  tone: (s) => isMonochrome(s) ? 100 : 10,
  background: (s) => MaterialDynamicColors.primaryFixedDim,
  secondBackground: (s) => MaterialDynamicColors.primaryFixed,
  contrastCurve: new ContrastCurve(4.5, 7, 11, 21)
});
MaterialDynamicColors.onPrimaryFixedVariant = DynamicColor.fromPalette({
  name: "on_primary_fixed_variant",
  palette: (s) => s.primaryPalette,
  tone: (s) => isMonochrome(s) ? 90 : 30,
  background: (s) => MaterialDynamicColors.primaryFixedDim,
  secondBackground: (s) => MaterialDynamicColors.primaryFixed,
  contrastCurve: new ContrastCurve(3, 4.5, 7, 11)
});
MaterialDynamicColors.secondaryFixed = DynamicColor.fromPalette({
  name: "secondary_fixed",
  palette: (s) => s.secondaryPalette,
  tone: (s) => isMonochrome(s) ? 80 : 90,
  isBackground: true,
  background: (s) => MaterialDynamicColors.highestSurface(s),
  contrastCurve: new ContrastCurve(1, 1, 3, 4.5),
  toneDeltaPair: (s) => new ToneDeltaPair(MaterialDynamicColors.secondaryFixed, MaterialDynamicColors.secondaryFixedDim, 10, "lighter", true)
});
MaterialDynamicColors.secondaryFixedDim = DynamicColor.fromPalette({
  name: "secondary_fixed_dim",
  palette: (s) => s.secondaryPalette,
  tone: (s) => isMonochrome(s) ? 70 : 80,
  isBackground: true,
  background: (s) => MaterialDynamicColors.highestSurface(s),
  contrastCurve: new ContrastCurve(1, 1, 3, 4.5),
  toneDeltaPair: (s) => new ToneDeltaPair(MaterialDynamicColors.secondaryFixed, MaterialDynamicColors.secondaryFixedDim, 10, "lighter", true)
});
MaterialDynamicColors.onSecondaryFixed = DynamicColor.fromPalette({
  name: "on_secondary_fixed",
  palette: (s) => s.secondaryPalette,
  tone: (s) => 10,
  background: (s) => MaterialDynamicColors.secondaryFixedDim,
  secondBackground: (s) => MaterialDynamicColors.secondaryFixed,
  contrastCurve: new ContrastCurve(4.5, 7, 11, 21)
});
MaterialDynamicColors.onSecondaryFixedVariant = DynamicColor.fromPalette({
  name: "on_secondary_fixed_variant",
  palette: (s) => s.secondaryPalette,
  tone: (s) => isMonochrome(s) ? 25 : 30,
  background: (s) => MaterialDynamicColors.secondaryFixedDim,
  secondBackground: (s) => MaterialDynamicColors.secondaryFixed,
  contrastCurve: new ContrastCurve(3, 4.5, 7, 11)
});
MaterialDynamicColors.tertiaryFixed = DynamicColor.fromPalette({
  name: "tertiary_fixed",
  palette: (s) => s.tertiaryPalette,
  tone: (s) => isMonochrome(s) ? 40 : 90,
  isBackground: true,
  background: (s) => MaterialDynamicColors.highestSurface(s),
  contrastCurve: new ContrastCurve(1, 1, 3, 4.5),
  toneDeltaPair: (s) => new ToneDeltaPair(MaterialDynamicColors.tertiaryFixed, MaterialDynamicColors.tertiaryFixedDim, 10, "lighter", true)
});
MaterialDynamicColors.tertiaryFixedDim = DynamicColor.fromPalette({
  name: "tertiary_fixed_dim",
  palette: (s) => s.tertiaryPalette,
  tone: (s) => isMonochrome(s) ? 30 : 80,
  isBackground: true,
  background: (s) => MaterialDynamicColors.highestSurface(s),
  contrastCurve: new ContrastCurve(1, 1, 3, 4.5),
  toneDeltaPair: (s) => new ToneDeltaPair(MaterialDynamicColors.tertiaryFixed, MaterialDynamicColors.tertiaryFixedDim, 10, "lighter", true)
});
MaterialDynamicColors.onTertiaryFixed = DynamicColor.fromPalette({
  name: "on_tertiary_fixed",
  palette: (s) => s.tertiaryPalette,
  tone: (s) => isMonochrome(s) ? 100 : 10,
  background: (s) => MaterialDynamicColors.tertiaryFixedDim,
  secondBackground: (s) => MaterialDynamicColors.tertiaryFixed,
  contrastCurve: new ContrastCurve(4.5, 7, 11, 21)
});
MaterialDynamicColors.onTertiaryFixedVariant = DynamicColor.fromPalette({
  name: "on_tertiary_fixed_variant",
  palette: (s) => s.tertiaryPalette,
  tone: (s) => isMonochrome(s) ? 90 : 30,
  background: (s) => MaterialDynamicColors.tertiaryFixedDim,
  secondBackground: (s) => MaterialDynamicColors.tertiaryFixed,
  contrastCurve: new ContrastCurve(3, 4.5, 7, 11)
});

// ../../../../../../sheet/node_modules/@material/material-color-utilities/dynamiccolor/dynamic_scheme.js
var DynamicScheme = class {
  constructor(args) {
    this.sourceColorArgb = args.sourceColorArgb;
    this.variant = args.variant;
    this.contrastLevel = args.contrastLevel;
    this.isDark = args.isDark;
    this.sourceColorHct = Hct.fromInt(args.sourceColorArgb);
    this.primaryPalette = args.primaryPalette;
    this.secondaryPalette = args.secondaryPalette;
    this.tertiaryPalette = args.tertiaryPalette;
    this.neutralPalette = args.neutralPalette;
    this.neutralVariantPalette = args.neutralVariantPalette;
    this.errorPalette = TonalPalette.fromHueAndChroma(25, 84);
  }
  /**
   * Support design spec'ing Dynamic Color by schemes that specify hue
   * rotations that should be applied at certain breakpoints.
   * @param sourceColor the source color of the theme, in HCT.
   * @param hues The "breakpoints", i.e. the hues at which a rotation should
   * be apply.
   * @param rotations The rotation that should be applied when source color's
   * hue is >= the same index in hues array, and <= the hue at the next index
   * in hues array.
   */
  static getRotatedHue(sourceColor, hues, rotations) {
    const sourceHue = sourceColor.hue;
    if (hues.length !== rotations.length) {
      throw new Error(`mismatch between hue length ${hues.length} & rotations ${rotations.length}`);
    }
    if (rotations.length === 1) {
      return sanitizeDegreesDouble(sourceColor.hue + rotations[0]);
    }
    const size = hues.length;
    for (let i = 0; i <= size - 2; i++) {
      const thisHue = hues[i];
      const nextHue = hues[i + 1];
      if (thisHue < sourceHue && sourceHue < nextHue) {
        return sanitizeDegreesDouble(sourceHue + rotations[i]);
      }
    }
    return sourceHue;
  }
  getArgb(dynamicColor) {
    return dynamicColor.getArgb(this);
  }
  getHct(dynamicColor) {
    return dynamicColor.getHct(this);
  }
  get primaryPaletteKeyColor() {
    return this.getArgb(MaterialDynamicColors.primaryPaletteKeyColor);
  }
  get secondaryPaletteKeyColor() {
    return this.getArgb(MaterialDynamicColors.secondaryPaletteKeyColor);
  }
  get tertiaryPaletteKeyColor() {
    return this.getArgb(MaterialDynamicColors.tertiaryPaletteKeyColor);
  }
  get neutralPaletteKeyColor() {
    return this.getArgb(MaterialDynamicColors.neutralPaletteKeyColor);
  }
  get neutralVariantPaletteKeyColor() {
    return this.getArgb(MaterialDynamicColors.neutralVariantPaletteKeyColor);
  }
  get background() {
    return this.getArgb(MaterialDynamicColors.background);
  }
  get onBackground() {
    return this.getArgb(MaterialDynamicColors.onBackground);
  }
  get surface() {
    return this.getArgb(MaterialDynamicColors.surface);
  }
  get surfaceDim() {
    return this.getArgb(MaterialDynamicColors.surfaceDim);
  }
  get surfaceBright() {
    return this.getArgb(MaterialDynamicColors.surfaceBright);
  }
  get surfaceContainerLowest() {
    return this.getArgb(MaterialDynamicColors.surfaceContainerLowest);
  }
  get surfaceContainerLow() {
    return this.getArgb(MaterialDynamicColors.surfaceContainerLow);
  }
  get surfaceContainer() {
    return this.getArgb(MaterialDynamicColors.surfaceContainer);
  }
  get surfaceContainerHigh() {
    return this.getArgb(MaterialDynamicColors.surfaceContainerHigh);
  }
  get surfaceContainerHighest() {
    return this.getArgb(MaterialDynamicColors.surfaceContainerHighest);
  }
  get onSurface() {
    return this.getArgb(MaterialDynamicColors.onSurface);
  }
  get surfaceVariant() {
    return this.getArgb(MaterialDynamicColors.surfaceVariant);
  }
  get onSurfaceVariant() {
    return this.getArgb(MaterialDynamicColors.onSurfaceVariant);
  }
  get inverseSurface() {
    return this.getArgb(MaterialDynamicColors.inverseSurface);
  }
  get inverseOnSurface() {
    return this.getArgb(MaterialDynamicColors.inverseOnSurface);
  }
  get outline() {
    return this.getArgb(MaterialDynamicColors.outline);
  }
  get outlineVariant() {
    return this.getArgb(MaterialDynamicColors.outlineVariant);
  }
  get shadow() {
    return this.getArgb(MaterialDynamicColors.shadow);
  }
  get scrim() {
    return this.getArgb(MaterialDynamicColors.scrim);
  }
  get surfaceTint() {
    return this.getArgb(MaterialDynamicColors.surfaceTint);
  }
  get primary() {
    return this.getArgb(MaterialDynamicColors.primary);
  }
  get onPrimary() {
    return this.getArgb(MaterialDynamicColors.onPrimary);
  }
  get primaryContainer() {
    return this.getArgb(MaterialDynamicColors.primaryContainer);
  }
  get onPrimaryContainer() {
    return this.getArgb(MaterialDynamicColors.onPrimaryContainer);
  }
  get inversePrimary() {
    return this.getArgb(MaterialDynamicColors.inversePrimary);
  }
  get secondary() {
    return this.getArgb(MaterialDynamicColors.secondary);
  }
  get onSecondary() {
    return this.getArgb(MaterialDynamicColors.onSecondary);
  }
  get secondaryContainer() {
    return this.getArgb(MaterialDynamicColors.secondaryContainer);
  }
  get onSecondaryContainer() {
    return this.getArgb(MaterialDynamicColors.onSecondaryContainer);
  }
  get tertiary() {
    return this.getArgb(MaterialDynamicColors.tertiary);
  }
  get onTertiary() {
    return this.getArgb(MaterialDynamicColors.onTertiary);
  }
  get tertiaryContainer() {
    return this.getArgb(MaterialDynamicColors.tertiaryContainer);
  }
  get onTertiaryContainer() {
    return this.getArgb(MaterialDynamicColors.onTertiaryContainer);
  }
  get error() {
    return this.getArgb(MaterialDynamicColors.error);
  }
  get onError() {
    return this.getArgb(MaterialDynamicColors.onError);
  }
  get errorContainer() {
    return this.getArgb(MaterialDynamicColors.errorContainer);
  }
  get onErrorContainer() {
    return this.getArgb(MaterialDynamicColors.onErrorContainer);
  }
  get primaryFixed() {
    return this.getArgb(MaterialDynamicColors.primaryFixed);
  }
  get primaryFixedDim() {
    return this.getArgb(MaterialDynamicColors.primaryFixedDim);
  }
  get onPrimaryFixed() {
    return this.getArgb(MaterialDynamicColors.onPrimaryFixed);
  }
  get onPrimaryFixedVariant() {
    return this.getArgb(MaterialDynamicColors.onPrimaryFixedVariant);
  }
  get secondaryFixed() {
    return this.getArgb(MaterialDynamicColors.secondaryFixed);
  }
  get secondaryFixedDim() {
    return this.getArgb(MaterialDynamicColors.secondaryFixedDim);
  }
  get onSecondaryFixed() {
    return this.getArgb(MaterialDynamicColors.onSecondaryFixed);
  }
  get onSecondaryFixedVariant() {
    return this.getArgb(MaterialDynamicColors.onSecondaryFixedVariant);
  }
  get tertiaryFixed() {
    return this.getArgb(MaterialDynamicColors.tertiaryFixed);
  }
  get tertiaryFixedDim() {
    return this.getArgb(MaterialDynamicColors.tertiaryFixedDim);
  }
  get onTertiaryFixed() {
    return this.getArgb(MaterialDynamicColors.onTertiaryFixed);
  }
  get onTertiaryFixedVariant() {
    return this.getArgb(MaterialDynamicColors.onTertiaryFixedVariant);
  }
};

// ../../../../../../sheet/node_modules/@material/material-color-utilities/palettes/core_palette.js
var CorePalette = class _CorePalette {
  /**
   * @param argb ARGB representation of a color
   */
  static of(argb) {
    return new _CorePalette(argb, false);
  }
  /**
   * @param argb ARGB representation of a color
   */
  static contentOf(argb) {
    return new _CorePalette(argb, true);
  }
  /**
   * Create a [CorePalette] from a set of colors
   */
  static fromColors(colors) {
    return _CorePalette.createPaletteFromColors(false, colors);
  }
  /**
   * Create a content [CorePalette] from a set of colors
   */
  static contentFromColors(colors) {
    return _CorePalette.createPaletteFromColors(true, colors);
  }
  static createPaletteFromColors(content, colors) {
    const palette = new _CorePalette(colors.primary, content);
    if (colors.secondary) {
      const p = new _CorePalette(colors.secondary, content);
      palette.a2 = p.a1;
    }
    if (colors.tertiary) {
      const p = new _CorePalette(colors.tertiary, content);
      palette.a3 = p.a1;
    }
    if (colors.error) {
      const p = new _CorePalette(colors.error, content);
      palette.error = p.a1;
    }
    if (colors.neutral) {
      const p = new _CorePalette(colors.neutral, content);
      palette.n1 = p.n1;
    }
    if (colors.neutralVariant) {
      const p = new _CorePalette(colors.neutralVariant, content);
      palette.n2 = p.n2;
    }
    return palette;
  }
  constructor(argb, isContent) {
    const hct = Hct.fromInt(argb);
    const hue = hct.hue;
    const chroma = hct.chroma;
    if (isContent) {
      this.a1 = TonalPalette.fromHueAndChroma(hue, chroma);
      this.a2 = TonalPalette.fromHueAndChroma(hue, chroma / 3);
      this.a3 = TonalPalette.fromHueAndChroma(hue + 60, chroma / 2);
      this.n1 = TonalPalette.fromHueAndChroma(hue, Math.min(chroma / 12, 4));
      this.n2 = TonalPalette.fromHueAndChroma(hue, Math.min(chroma / 6, 8));
    } else {
      this.a1 = TonalPalette.fromHueAndChroma(hue, Math.max(48, chroma));
      this.a2 = TonalPalette.fromHueAndChroma(hue, 16);
      this.a3 = TonalPalette.fromHueAndChroma(hue + 60, 24);
      this.n1 = TonalPalette.fromHueAndChroma(hue, 4);
      this.n2 = TonalPalette.fromHueAndChroma(hue, 8);
    }
    this.error = TonalPalette.fromHueAndChroma(25, 84);
  }
};

// ../../../../../../sheet/node_modules/@material/material-color-utilities/scheme/scheme_expressive.js
var SchemeExpressive = class _SchemeExpressive extends DynamicScheme {
  constructor(sourceColorHct, isDark, contrastLevel) {
    super({
      sourceColorArgb: sourceColorHct.toInt(),
      variant: Variant.EXPRESSIVE,
      contrastLevel,
      isDark,
      primaryPalette: TonalPalette.fromHueAndChroma(sanitizeDegreesDouble(sourceColorHct.hue + 240), 40),
      secondaryPalette: TonalPalette.fromHueAndChroma(DynamicScheme.getRotatedHue(sourceColorHct, _SchemeExpressive.hues, _SchemeExpressive.secondaryRotations), 24),
      tertiaryPalette: TonalPalette.fromHueAndChroma(DynamicScheme.getRotatedHue(sourceColorHct, _SchemeExpressive.hues, _SchemeExpressive.tertiaryRotations), 32),
      neutralPalette: TonalPalette.fromHueAndChroma(sourceColorHct.hue + 15, 8),
      neutralVariantPalette: TonalPalette.fromHueAndChroma(sourceColorHct.hue + 15, 12)
    });
  }
};
SchemeExpressive.hues = [
  0,
  21,
  51,
  121,
  151,
  191,
  271,
  321,
  360
];
SchemeExpressive.secondaryRotations = [
  45,
  95,
  45,
  20,
  45,
  90,
  45,
  45,
  45
];
SchemeExpressive.tertiaryRotations = [
  120,
  120,
  20,
  45,
  20,
  15,
  20,
  120,
  120
];

// ../../../../../../sheet/node_modules/@material/material-color-utilities/scheme/scheme_vibrant.js
var SchemeVibrant = class _SchemeVibrant extends DynamicScheme {
  constructor(sourceColorHct, isDark, contrastLevel) {
    super({
      sourceColorArgb: sourceColorHct.toInt(),
      variant: Variant.VIBRANT,
      contrastLevel,
      isDark,
      primaryPalette: TonalPalette.fromHueAndChroma(sourceColorHct.hue, 200),
      secondaryPalette: TonalPalette.fromHueAndChroma(DynamicScheme.getRotatedHue(sourceColorHct, _SchemeVibrant.hues, _SchemeVibrant.secondaryRotations), 24),
      tertiaryPalette: TonalPalette.fromHueAndChroma(DynamicScheme.getRotatedHue(sourceColorHct, _SchemeVibrant.hues, _SchemeVibrant.tertiaryRotations), 32),
      neutralPalette: TonalPalette.fromHueAndChroma(sourceColorHct.hue, 10),
      neutralVariantPalette: TonalPalette.fromHueAndChroma(sourceColorHct.hue, 12)
    });
  }
};
SchemeVibrant.hues = [
  0,
  41,
  61,
  101,
  131,
  181,
  251,
  301,
  360
];
SchemeVibrant.secondaryRotations = [
  18,
  15,
  10,
  12,
  15,
  18,
  15,
  12,
  12
];
SchemeVibrant.tertiaryRotations = [
  35,
  30,
  20,
  25,
  30,
  35,
  30,
  25,
  25
];

// ../../../../../../sheet/node_modules/@material/material-color-utilities/score/score.js
var SCORE_OPTION_DEFAULTS = {
  desired: 4,
  fallbackColorARGB: 4282549748,
  filter: true
  // Avoid unsuitable colors.
};
function compare(a, b) {
  if (a.score > b.score) {
    return -1;
  } else if (a.score < b.score) {
    return 1;
  }
  return 0;
}
var Score = class _Score {
  constructor() {
  }
  /**
   * Given a map with keys of colors and values of how often the color appears,
   * rank the colors based on suitability for being used for a UI theme.
   *
   * @param colorsToPopulation map with keys of colors and values of how often
   *     the color appears, usually from a source image.
   * @param {ScoreOptions} options optional parameters.
   * @return Colors sorted by suitability for a UI theme. The most suitable
   *     color is the first item, the least suitable is the last. There will
   *     always be at least one color returned. If all the input colors
   *     were not suitable for a theme, a default fallback color will be
   *     provided, Google Blue.
   */
  static score(colorsToPopulation, options) {
    const { desired, fallbackColorARGB, filter } = { ...SCORE_OPTION_DEFAULTS, ...options };
    const colorsHct = [];
    const huePopulation = new Array(360).fill(0);
    let populationSum = 0;
    for (const [argb, population] of colorsToPopulation.entries()) {
      const hct = Hct.fromInt(argb);
      colorsHct.push(hct);
      const hue = Math.floor(hct.hue);
      huePopulation[hue] += population;
      populationSum += population;
    }
    const hueExcitedProportions = new Array(360).fill(0);
    for (let hue = 0; hue < 360; hue++) {
      const proportion = huePopulation[hue] / populationSum;
      for (let i = hue - 14; i < hue + 16; i++) {
        const neighborHue = sanitizeDegreesInt(i);
        hueExcitedProportions[neighborHue] += proportion;
      }
    }
    const scoredHct = new Array();
    for (const hct of colorsHct) {
      const hue = sanitizeDegreesInt(Math.round(hct.hue));
      const proportion = hueExcitedProportions[hue];
      if (filter && (hct.chroma < _Score.CUTOFF_CHROMA || proportion <= _Score.CUTOFF_EXCITED_PROPORTION)) {
        continue;
      }
      const proportionScore = proportion * 100 * _Score.WEIGHT_PROPORTION;
      const chromaWeight = hct.chroma < _Score.TARGET_CHROMA ? _Score.WEIGHT_CHROMA_BELOW : _Score.WEIGHT_CHROMA_ABOVE;
      const chromaScore = (hct.chroma - _Score.TARGET_CHROMA) * chromaWeight;
      const score = proportionScore + chromaScore;
      scoredHct.push({ hct, score });
    }
    scoredHct.sort(compare);
    const chosenColors = [];
    for (let differenceDegrees2 = 90; differenceDegrees2 >= 15; differenceDegrees2--) {
      chosenColors.length = 0;
      for (const { hct } of scoredHct) {
        const duplicateHue = chosenColors.find((chosenHct) => {
          return differenceDegrees(hct.hue, chosenHct.hue) < differenceDegrees2;
        });
        if (!duplicateHue) {
          chosenColors.push(hct);
        }
        if (chosenColors.length >= desired)
          break;
      }
      if (chosenColors.length >= desired)
        break;
    }
    const colors = [];
    if (chosenColors.length === 0) {
      colors.push(fallbackColorARGB);
    }
    for (const chosenHct of chosenColors) {
      colors.push(chosenHct.toInt());
    }
    return colors;
  }
};
Score.TARGET_CHROMA = 48;
Score.WEIGHT_PROPORTION = 0.7;
Score.WEIGHT_CHROMA_ABOVE = 0.3;
Score.WEIGHT_CHROMA_BELOW = 0.1;
Score.CUTOFF_CHROMA = 5;
Score.CUTOFF_EXCITED_PROPORTION = 0.01;

// ../../../../../../sheet/node_modules/@material/material-color-utilities/utils/string_utils.js
function hexFromArgb(argb) {
  const r = redFromArgb(argb);
  const g = greenFromArgb(argb);
  const b = blueFromArgb(argb);
  const outParts = [r.toString(16), g.toString(16), b.toString(16)];
  for (const [i, part] of outParts.entries()) {
    if (part.length === 1) {
      outParts[i] = "0" + part;
    }
  }
  return "#" + outParts.join("");
}
function argbFromHex(hex) {
  hex = hex.replace("#", "");
  const isThree = hex.length === 3;
  const isSix = hex.length === 6;
  const isEight = hex.length === 8;
  if (!isThree && !isSix && !isEight) {
    throw new Error("unexpected hex " + hex);
  }
  let r = 0;
  let g = 0;
  let b = 0;
  if (isThree) {
    r = parseIntHex(hex.slice(0, 1).repeat(2));
    g = parseIntHex(hex.slice(1, 2).repeat(2));
    b = parseIntHex(hex.slice(2, 3).repeat(2));
  } else if (isSix) {
    r = parseIntHex(hex.slice(0, 2));
    g = parseIntHex(hex.slice(2, 4));
    b = parseIntHex(hex.slice(4, 6));
  } else if (isEight) {
    r = parseIntHex(hex.slice(2, 4));
    g = parseIntHex(hex.slice(4, 6));
    b = parseIntHex(hex.slice(6, 8));
  }
  return (255 << 24 | (r & 255) << 16 | (g & 255) << 8 | b & 255) >>> 0;
}
function parseIntHex(value) {
  return parseInt(value, 16);
}

// ../../../../../../sheet/node_modules/@universal-material/web/theme/css-var-builder.js
var CssVarBuilder = class _CssVarBuilder {
  constructor() {
    this.content = "";
  }
  static create() {
    return new _CssVarBuilder();
  }
  add(name, value) {
    const cssVar = `  ${name}: ${value};
`;
    this.content += cssVar;
    return this;
  }
  addFromArgb(name, argb) {
    this.add(`--u-color-${name}`, hexFromArgb(argb));
    return this;
  }
  addLightAndDarkFromArgb(name, lightArgb, darkArgb) {
    this.add(`--u-color-${name}`, `light-dark(${hexFromArgb(lightArgb)}, ${hexFromArgb(darkArgb)})`);
    return this;
  }
  build() {
    return this.content;
  }
};

// ../../../../../../sheet/node_modules/@universal-material/web/theme/neutral-colors.js
var neutralColors = [
  { name: "surface", lightTone: 98, darkTone: 6 },
  { name: "surface-bright", lightTone: 98, darkTone: 24 },
  { name: "surface-dim", lightTone: 87, darkTone: 6 },
  { name: "surface-container-lowest", lightTone: 100, darkTone: 4 },
  { name: "surface-container-low", lightTone: 96, darkTone: 10 },
  { name: "surface-container", lightTone: 94, darkTone: 12 },
  { name: "surface-container-high", lightTone: 92, darkTone: 17 },
  { name: "surface-container-highest", lightTone: 90, darkTone: 22 },
  { name: "on-surface", lightTone: 10, darkTone: 90 },
  { name: "light", fixedTone: 98 },
  { name: "on-light", fixedTone: 10 },
  { name: "dark", fixedTone: 6 },
  { name: "on-dark", fixedTone: 90 },
  { name: "scrim", fixedTone: 0 },
  { name: "shadow", fixedTone: 0 }
];
var neutralVariantColors = [
  { name: "surface-variant", lightTone: 90, darkTone: 30 },
  { name: "on-surface-variant", lightTone: 30, darkTone: 80 },
  { name: "outline", lightTone: 50, darkTone: 60 },
  { name: "outline-variant", lightTone: 80, darkTone: 30 }
];

// ../../../../../../sheet/node_modules/@universal-material/web/theme/theme-builder.js
var getCss = (selector, content) => `${selector} {
${content}}`;
var ThemeBuilder = class _ThemeBuilder {
  #corePalette;
  constructor(primaryColorHex) {
    this.colors = [];
    this.partial = false;
    this.cssClass = null;
    this.#corePalette = CorePalette.of(argbFromHex(primaryColorHex));
    this.addColorFromPalette("primary", this.#corePalette.a1);
  }
  static create(primaryColorHex) {
    return new _ThemeBuilder(primaryColorHex);
  }
  static createPartial(primaryColorHex) {
    const themeBuilder = new _ThemeBuilder(primaryColorHex);
    themeBuilder.partial = true;
    return themeBuilder;
  }
  addColorFromHex(name, hex) {
    const palette = TonalPalette.fromInt(argbFromHex(hex));
    this.addColorFromPalette(name, palette);
    return this;
  }
  addColorFromPalette(name, palette) {
    this.colors.push({ name, lightTone: 40, darkTone: 80, tonalPalette: palette });
    this.colors.push({ name: `on-${name}`, lightTone: 100, darkTone: 20, tonalPalette: palette });
    this.colors.push({ name: `${name}-container`, lightTone: 90, darkTone: 30, tonalPalette: palette });
    this.colors.push({ name: `on-${name}-container`, lightTone: 10, darkTone: 90, tonalPalette: palette });
    this.colors.push({ name: `${name}-fixed`, fixedTone: 90, tonalPalette: palette });
    this.colors.push({ name: `${name}-fixed-dim`, fixedTone: 80, tonalPalette: palette });
    this.colors.push({ name: `on-${name}-fixed`, fixedTone: 10, tonalPalette: palette });
    this.colors.push({ name: `on-${name}-fixed-variant`, fixedTone: 30, tonalPalette: palette });
    return this;
  }
  addStaticColor(name, hex, tone = 80) {
    const palette = TonalPalette.fromInt(argbFromHex(hex));
    this.colors.push({ name, fixedTone: tone, tonalPalette: palette });
    this.colors.push({ name: `on-${name}`, fixedTone: 15, tonalPalette: palette });
    this.colors.push({ name: `${name}-container`, fixedTone: 90, tonalPalette: palette });
    this.colors.push({ name: `on-${name}-container`, fixedTone: 15, tonalPalette: palette });
    return this;
  }
  setCssClass(cssClass) {
    this.cssClass = cssClass;
    return this;
  }
  ensureCssClassStartsWithDot() {
    if (!this.cssClass || this.cssClass.startsWith(".")) {
      return;
    }
    this.cssClass = `.${this.cssClass}`;
  }
  ensureThemeColors() {
    if (!this.colors.find((c) => c.name === "secondary")) {
      this.addColorFromPalette("secondary", this.#corePalette.a2);
    }
    if (!this.colors.find((c) => c.name === "tertiary")) {
      this.addColorFromPalette("tertiary", this.#corePalette.a3);
    }
  }
  ensureStatusColors() {
    if (!this.colors.find((c) => c.name === "success")) {
      this.addStaticColor("success", "#198754", 60);
    }
    if (!this.colors.find((c) => c.name === "info")) {
      this.addStaticColor("info", "#0dcaf0");
    }
    if (!this.colors.find((c) => c.name === "warning")) {
      this.addStaticColor("warning", "#ffc107");
    }
    if (!this.colors.find((c) => c.name === "error")) {
      this.addColorFromHex("error", "#b3261e");
    }
  }
  getNeutralVariables() {
    const builder = CssVarBuilder.create();
    this.addColors(builder, neutralColors, this.#corePalette.n1);
    builder.add("--u-color-body", "var(--u-color-surface)").add("--u-color-inverse-body", "var(--u-color-inverse-surface)").add("--u-color-on-body", "var(--u-color-on-surface)").add("--u-color-on-inverse-body", "var(--u-color-on-inverse-surface)");
    return builder.build();
  }
  getNeutralVariantVariables() {
    const builder = CssVarBuilder.create();
    this.addColors(builder, neutralVariantColors, this.#corePalette.n2);
    return builder.build();
  }
  getColorVariables(color) {
    const builder = CssVarBuilder.create();
    this.addToneColor(builder, color, color.tonalPalette);
    return builder.build();
  }
  getColorsVariables() {
    let variables = "";
    for (const color of this.colors) {
      variables += this.getColorVariables(color);
    }
    variables += this.getNeutralVariables();
    variables += this.getNeutralVariantVariables();
    return variables;
  }
  addColors(builder, colors, palette) {
    for (const color of colors) {
      this.addToneColor(builder, color, palette);
    }
  }
  addToneColor(builder, color, palette) {
    if (color.fixedTone !== void 0) {
      builder.addFromArgb(color.name, palette.tone(color.fixedTone));
      return;
    }
    const inverseName = `inverse-${color.name}`.replace("inverse-on", "on-inverse");
    builder.addLightAndDarkFromArgb(color.name, palette.tone(color.lightTone), palette.tone(color.darkTone)).addLightAndDarkFromArgb(inverseName, palette.tone(color.darkTone), palette.tone(color.lightTone));
    if (color.name === "surface" || color.name === "on-surface") {
      const prefix = color.name.startsWith("on-") ? "on-" : "";
      builder.addFromArgb(`${prefix}light-surface`, palette.tone(color.lightTone));
      builder.addFromArgb(`${prefix}dark-surface`, palette.tone(color.darkTone));
    }
  }
  build() {
    this.ensureCssClassStartsWithDot();
    const selector = this.cssClass ?? ":root";
    this.ensureThemeColors();
    if (!this.partial) {
      this.ensureStatusColors();
    }
    const variables = `${getCss(selector, this.getColorsVariables())}
`;
    return variables;
  }
};

// ../../../sheet/packages/sheet/src/chrome-theme.ts
var ACCENTS = [
  { id: "green", seed: "#2E8B4E", label: { en: "Green", pt: "Verde", es: "Verde" } },
  { id: "teal", seed: "#1F7A75", label: { en: "Teal", pt: "Verde-azulado", es: "Verde azulado" } },
  { id: "blue", seed: "#1A73E8", label: { en: "Blue", pt: "Azul", es: "Azul" } },
  { id: "amber", seed: "#A6791F", label: { en: "Amber", pt: "\xC2mbar", es: "\xC1mbar" } },
  { id: "red", seed: "#C0392B", label: { en: "Red", pt: "Vermelho", es: "Rojo" } },
  { id: "purple", seed: "#6750A4", label: { en: "Purple", pt: "Roxo", es: "Morado" } },
  { id: "neutral", seed: "#5F6368", label: { en: "Neutral", pt: "Neutro", es: "Neutro" } }
];
var cache = /* @__PURE__ */ new Map();
function themeCss(seed) {
  let css = cache.get(seed);
  if (!css) {
    css = ThemeBuilder.create(seed).build().replace(/:root\b/g, ":host");
    cache.set(seed, css);
  }
  return css;
}
function pageDefinesTokens(host) {
  const parent = host.parentElement ?? host.getRootNode().host ?? null;
  if (!parent || typeof getComputedStyle !== "function") return false;
  return getComputedStyle(parent).getPropertyValue("--u-color-surface").trim() !== "";
}
function applyTheme(host, root, accent, explicit) {
  let s = root.querySelector("style[data-us-theme]");
  if (!explicit && pageDefinesTokens(host)) {
    s?.remove();
    return;
  }
  const seed = (ACCENTS.find((a) => a.id === accent) ?? ACCENTS[0]).seed;
  if (!s) {
    s = document.createElement("style");
    s.dataset["usTheme"] = "";
    root.prepend(s);
  }
  const css = themeCss(seed);
  if (s.textContent !== css) s.textContent = css;
}

// ../../../sheet/packages/sheet/src/chrome-widgets.ts
function iconSpan(name) {
  const i = document.createElement("span");
  i.style.display = "contents";
  i.innerHTML = symbol(name);
  return i;
}
function comboParts(b) {
  const text = document.createElement("span");
  text.className = "uo-drop-text";
  const chev = document.createElement("span");
  chev.className = "uo-chev";
  chev.innerHTML = symbol("arrow_drop_down");
  b.append(text, chev);
  return text;
}
function btn(cls, id, title) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = cls;
  b.dataset["a"] = id;
  b.title = title;
  b.setAttribute("aria-label", title);
  b.addEventListener("mousedown", (e) => e.preventDefault());
  ripple(b);
  return b;
}
var t = (ctx, l) => ctx.registry.text(l);
var loaded = (env) => env.el.getSheetNames().length > 0;
var titleWidget = (env) => ({
  id: "title",
  widget: (ctx) => {
    const input = document.createElement("input");
    input.className = "uo-title";
    input.dataset["a"] = "title";
    input.spellcheck = false;
    input.title = env.app.ui.L.docTitle;
    input.setAttribute("aria-label", input.title);
    input.addEventListener("change", () => {
      env.app.setTitle(input.value.trim());
      ctx.after();
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        input.blur();
        ctx.after();
      }
    });
    return {
      el: input,
      sync: () => {
        const v = env.app.title || env.app.ui.L.untitled;
        if (env.root.activeElement !== input && input.value !== v) input.value = v;
      }
    };
  }
});
var saveWidget = (env) => ({
  id: "save",
  widget: (ctx) => {
    const b = btn("uo-pill uo-pill-primary", "save", ctx.registry.tooltip("save"));
    const span = document.createElement("span");
    b.prepend(iconSpan("save"), span);
    b.addEventListener("click", () => {
      void ctx.registry.run("save");
    });
    return {
      el: b,
      sync: () => {
        span.textContent = `${ctx.registry.label("save")} .xlsx`;
        b.disabled = !loaded(env);
      }
    };
  }
});
async function families() {
  try {
    return await FontResolver.shared().listFamilies();
  } catch {
    return [];
  }
}
var fontWidget = (env, width = 130) => ({
  id: "font:family",
  widget: (ctx) => {
    const b = btn("uo-btn uo-drop uo-combo", "font", t(ctx, { en: "Font", pt: "Fonte", es: "Fuente" }));
    b.style.width = `${width}px`;
    const text = comboParts(b);
    let list = [];
    void families().then((f) => {
      list = f;
    });
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const cur = env.el.getCellFormat().fontName;
      const base = env.el.defaultFontName;
      const names = [.../* @__PURE__ */ new Set([base, cur, ...list])];
      toggleMenu(b, () => names.map((f) => ({
        id: `font:${f}`,
        label: f,
        checked: f === cur,
        onClick: () => {
          env.el.setFont({ name: f });
          ctx.after();
        }
      })), ctx);
    });
    return {
      el: b,
      sync: () => {
        text.textContent = loaded(env) ? env.el.getCellFormat().fontName : "";
        b.disabled = !loaded(env);
      }
    };
  }
});
var sizeWidget = (env, variant) => ({
  id: "font:size",
  widget: (ctx) => {
    const wrap = document.createElement("span");
    wrap.style.cssText = "display:inline-flex;align-items:center;gap:1px";
    const input = document.createElement("input");
    input.className = "uo-num";
    input.dataset["a"] = "size";
    input.inputMode = "decimal";
    input.maxLength = 5;
    input.title = t(ctx, { en: "Font size", pt: "Tamanho da fonte", es: "Tama\xF1o de fuente" });
    input.setAttribute("aria-label", input.title);
    const apply = () => {
      const v = parseFloat(input.value.replace(",", "."));
      if (!isNaN(v) && v >= 1 && v <= 409) env.el.setFont({ size: Math.round(v * 2) / 2 });
      ctx.after();
    };
    input.addEventListener("change", apply);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        apply();
        env.el.focus();
      }
    });
    input.addEventListener("focus", () => input.select());
    if (variant === "steppers") {
      const minus = btn("uo-btn", "shrink", ctx.registry.tooltip("shrink"));
      minus.innerHTML = symbol("remove");
      minus.addEventListener("click", () => {
        void ctx.registry.run("shrink");
      });
      const plus = btn("uo-btn", "grow", ctx.registry.tooltip("grow"));
      plus.innerHTML = symbol("add");
      plus.addEventListener("click", () => {
        void ctx.registry.run("grow");
      });
      wrap.append(minus, input, plus);
    } else {
      input.style.width = "44px";
      const drop = btn("uo-btn uo-split-arrow", "size:menu", input.title);
      drop.innerHTML = symbol("arrow_drop_down");
      drop.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleMenu(drop, () => FONT_SIZES.map((s) => ({
          label: String(s),
          checked: input.value === String(s),
          onClick: () => {
            env.el.setFont({ size: s });
            ctx.after();
          }
        })), ctx);
      });
      wrap.append(input, drop);
    }
    return {
      el: wrap,
      sync: () => {
        const ok = loaded(env);
        if (ok && env.root.activeElement !== input) input.value = String(env.el.getCellFormat().fontSize).replace(".", t(ctx, { en: ".", pt: ",", es: "," }));
        for (const x of wrap.querySelectorAll("input,button")) x.disabled = !ok;
      }
    };
  }
});
var CATEGORY = {
  general: { en: "General", pt: "Geral", es: "General" },
  number: { en: "Number", pt: "N\xFAmero", es: "N\xFAmero" },
  currency: { en: "Currency", pt: "Moeda", es: "Moneda" },
  accounting: { en: "Accounting", pt: "Cont\xE1bil", es: "Contabilidad" },
  date: { en: "Date", pt: "Data", es: "Fecha" },
  time: { en: "Time", pt: "Hora", es: "Hora" },
  percent: { en: "Percentage", pt: "Porcentagem", es: "Porcentaje" },
  fraction: { en: "Fraction", pt: "Fra\xE7\xE3o", es: "Fracci\xF3n" },
  scientific: { en: "Scientific", pt: "Cient\xEDfico", es: "Cient\xEDfica" },
  text: { en: "Text", pt: "Texto", es: "Texto" },
  custom: { en: "Custom", pt: "Personalizado", es: "Personalizado" }
};
function categoryOf(code) {
  const c = code.split(";")[0].replace(/"[^"]*"/g, "").replace(/\[[^\]]*\]/g, (m) => /^\[\$[^-\]]/.test(m) ? "$" : "");
  if (/^general$/i.test(code.trim())) return "general";
  if (c.trim() === "@") return "text";
  if (/_\(|_-|\*/.test(code) && /[$€£¥]|R\\?\$/.test(code)) return "accounting";
  if (/[$€£¥]|R\$/.test(code)) return "currency";
  if (/%/.test(c)) return "percent";
  if (/E[+-]/i.test(c)) return "scientific";
  if (/[?#0]\s*\/\s*[?#0]/.test(c)) return "fraction";
  if (/[dy]/i.test(c) || /m/i.test(c) && !/[hs]/i.test(c)) return "date";
  if (/[hs]/i.test(c)) return "time";
  if (/[0#]/.test(c)) return "number";
  return "custom";
}
var numberFormatMenu = () => [
  "numfmt:general",
  "numfmt:number",
  "numfmt:currency",
  "numfmt:accounting",
  "numfmt:shortDate",
  "numfmt:longDate",
  "numfmt:time",
  "numfmt:percent",
  "numfmt:fraction",
  "numfmt:scientific",
  "numfmt:text",
  "-",
  "numfmt:custom"
];
var numberFormatWidget = (env, width = 120) => ({
  id: "numfmt:combo",
  widget: (ctx) => {
    const b = btn("uo-btn uo-drop uo-combo", "numfmt", t(ctx, { en: "Number format", pt: "Formato de n\xFAmero", es: "Formato de n\xFAmero" }));
    b.style.width = `${width}px`;
    const text = comboParts(b);
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleMenu(b, numberFormatMenu, ctx);
    });
    return {
      el: b,
      sync: () => {
        const ok = loaded(env);
        text.textContent = ok ? t(ctx, CATEGORY[categoryOf(env.el.getCellFormat().numFmtCode)]) : "";
        b.disabled = !ok;
      }
    };
  }
});
var zoomItem = (env) => ({
  menu: () => zoomMenu(env),
  id: "zoom",
  label: { en: "Zoom", pt: "Zoom", es: "Zoom" },
  text: () => `${Math.round(env.el.getZoom() * 100)}%`,
  isEnabled: () => loaded(env)
});
var zoomMenu = (env) => [
  ...ZOOMS.map((z) => ({
    id: `zoom:${z}`,
    label: `${z}%`,
    checked: Math.round(env.el.getZoom() * 100) === z,
    onClick: () => {
      env.el.setZoom(z / 100);
      env.el.focus();
    }
  })),
  "-",
  "zoomin",
  "zoomout"
];
var moreColors = (ctx, label, onPick) => ({
  icon: "palette",
  label,
  onClick: () => {
    const input = document.createElement("input");
    input.type = "color";
    input.style.cssText = "position:fixed;left:-100px;top:0;opacity:0";
    ctx.layer.appendChild(input);
    input.addEventListener("change", () => {
      onPick(input.value.toUpperCase());
      input.remove();
      ctx.after();
    });
    input.addEventListener("blur", () => setTimeout(() => input.remove(), 1e3));
    input.click();
  }
});
var fontColorMenu = (env, ctx) => {
  const pick = (hex) => {
    env.app.lastFontColor = hex;
    env.el.setFont({ color: hex });
    ctx.after();
  };
  return [
    { id: "color:auto", label: { en: "Automatic", pt: "Autom\xE1tico", es: "Autom\xE1tico" }, swatch: "#000000", onClick: () => {
      env.el.setFont({ color: null });
      ctx.after();
    } },
    { content: (close) => colorGrid({ colors: OFFICE_COLORS.map((h) => ({ value: `#${h}`, css: `#${h}` })), selected: env.el.getCellFormat().color, onPick: pick, close }) },
    moreColors(ctx, t(ctx, { en: "More colors\u2026", pt: "Mais cores\u2026", es: "M\xE1s colores\u2026" }), pick)
  ];
};
var fillColorMenu = (env, ctx) => {
  const pick = (hex) => {
    env.app.lastFill = hex;
    env.el.setFormat({ fill: hex });
    ctx.after();
  };
  return [
    { id: "fill:none", label: { en: "No fill", pt: "Sem preenchimento", es: "Sin relleno" }, swatch: "", onClick: () => {
      env.el.setFormat({ fill: null });
      ctx.after();
    } },
    { content: (close) => colorGrid({ colors: OFFICE_COLORS.map((h) => ({ value: `#${h}`, css: `#${h}` })), selected: env.el.getCellFormat().fill, onPick: pick, close }) },
    moreColors(ctx, t(ctx, { en: "More colors\u2026", pt: "Mais cores\u2026", es: "M\xE1s colores\u2026" }), pick)
  ];
};
var bordersMenu = () => [
  "borders:bottom",
  "borders:top",
  "borders:left",
  "borders:right",
  "-",
  "borders:none",
  "borders:all",
  "borders:outside",
  "borders:thickOutside"
];
var mergeMenu = () => ["merge:center", "merge:across", "merge:cells", "merge:off"];
var autosumMenu = () => ["autosum:sum", "autosum:average", "autosum:count", "autosum:max", "autosum:min", "-", "function"];
var clearMenu = () => ["clear:all", "clear:formats", "clear:contents"];
var fillMenu = () => ["fill:down", "fill:right"];
var freezeMenu = () => ["freeze:panes", "freeze:topRow", "freeze:firstCol", "-", "freeze:off"];
var findMenu = () => ["find", "replace", "goto"];
var pasteMenu = () => ["paste", "paste:values"];
var alignMenu = () => ["align:left", "align:center", "align:right", "-", "valign:top", "valign:center", "valign:bottom", "-", "indent", "outdent", "-", "wrap"];
var formatCellsMenu = () => [
  "row:height",
  "row:autofit",
  "-",
  "col:width",
  "col:autofit",
  "-",
  { id: "hideUnhide", label: { en: "Hide & unhide", pt: "Ocultar e reexibir", es: "Ocultar y mostrar" }, icon: "visibility_off", submenu: ["row:hide", "col:hide", "-", "row:unhide", "col:unhide"] },
  "-",
  "dlg:formatCells"
];
var themeMenu = (env) => {
  const cur = env.el.getAttribute("theme");
  const set = (m) => {
    if (m === null) env.el.removeAttribute("theme");
    else env.el.setAttribute("theme", m);
    env.app.prefs.set("theme", m ?? "");
    env.applyTheme();
  };
  return [
    { id: "theme:page", label: { en: "Follow the page", pt: "Seguir a p\xE1gina", es: "Seguir la p\xE1gina" }, icon: "web_asset", checked: !cur, onClick: () => set(null) },
    "-",
    ...[["auto", "Automatic (system)", "Autom\xE1tico (sistema)", "Autom\xE1tico (sistema)", "brightness_auto"], ["light", "Light", "Claro", "Claro", "light_mode"], ["dark", "Dark", "Escuro", "Oscuro", "dark_mode"]].map(([m, en, pt, es, icon]) => ({ id: `theme:${m}`, label: { en, pt, es }, icon, checked: cur === m, onClick: () => set(m) }))
  ];
};
var accentMenu = (env, ctx) => [{
  content: (close) => colorGrid({
    colors: ACCENTS.map((a) => ({ value: a.id, css: a.id === "neutral" ? "linear-gradient(135deg,#111 0 50%,#fff 50% 100%)" : a.seed, title: ctx.registry.text(a.label) })),
    columns: 7,
    selected: env.app.accent,
    close,
    onPick: (id) => {
      env.app.chosenAccent = id;
      env.app.prefs.set("accent", id);
      if (env.el.hasAttribute("accent")) env.el.setAttribute("accent", id);
      env.applyTheme();
      ctx.after();
    }
  })
}];

// ../../../sheet/packages/sheet/src/chrome-layout.ts
var L2 = (en, pt, es) => ({ en, pt, es });
var sub = (id, label, icon, items) => ({ id, label, ...icon ? { icon } : {}, submenu: items });
function menus(env, ctx) {
  return {
    exportAs: sub("export", L2("Download", "Baixar", "Descargar"), "download", () => ["export:pdf", "export:ods", "export:csv", "export:tsv", "export:html", "export:md", "export:xml"]),
    clear: sub("clearMenu", L2("Clear", "Limpar", "Borrar"), "ink_eraser", clearMenu),
    fill: sub("fillMenu", L2("Fill", "Preencher", "Rellenar"), "arrow_forward", fillMenu),
    zoom: sub("zoomMenu", L2("Zoom", "Zoom", "Zoom"), "zoom_in", () => zoomMenu(env)),
    freeze: sub("freezeMenu", L2("Freeze", "Congelar", "Inmovilizar"), "table_rows", freezeMenu),
    theme: sub("theme", L2("Theme", "Tema", "Tema"), "contrast", () => themeMenu(env)),
    accent: sub("accent", L2("Accent color", "Cor de destaque", "Color de \xE9nfasis"), "palette", () => accentMenu(env, ctx)),
    toolbar: sub("toolbar", L2("Toolbar", "Barra de ferramentas", "Barra de herramientas"), "toolbar", () => ["toolbar:compact", "toolbar:ribbon"]),
    number: sub("numberMenu", L2("Number", "N\xFAmero", "N\xFAmero"), "numbers", () => [...numberFormatMenu(), "-", "numfmt:comma", "numfmt:percent0", "decimal:inc", "decimal:dec"]),
    text: sub("textMenu", L2("Text", "Texto", "Texto"), "format_bold", () => ["bold", "italic", "underline", "strike", "-", "grow", "shrink"]),
    align: sub("alignMenu", L2("Alignment", "Alinhamento", "Alineaci\xF3n"), "format_align_left", alignMenu),
    merge: sub("mergeMenu", L2("Merge cells", "Mesclar c\xE9lulas", "Combinar celdas"), "cell_merge", mergeMenu),
    borders: sub("bordersMenu", L2("Borders", "Bordas", "Bordes"), "border_all", bordersMenu),
    color: sub("colorMenu", L2("Font color", "Cor da fonte", "Color de fuente"), "format_color_text", () => fontColorMenu(env, ctx)),
    fillColor: sub("fillColorMenu", L2("Fill color", "Cor de preenchimento", "Color de relleno"), "format_color_fill", () => fillColorMenu(env, ctx)),
    rows: sub("rowsMenu", L2("Rows", "Linhas", "Filas"), "table_rows", () => ["row:height", "row:autofit", "-", "row:hide", "row:unhide"]),
    cols: sub("colsMenu", L2("Columns", "Colunas", "Columnas"), "view_column", () => ["col:width", "col:autofit", "-", "col:hide", "col:unhide"]),
    autosum: sub("autosumMenu", L2("AutoSum", "AutoSoma", "Autosuma"), "functions", autosumMenu)
  };
}
var fileMenu = (m) => [
  "new",
  "open",
  "-",
  "save",
  "saveAs",
  m.exportAs,
  "-",
  "print",
  "-",
  "properties"
];
function compactLayout(env, ctx) {
  const m = menus(env, ctx);
  return {
    title: titleWidget(env),
    trailing: [saveWidget(env)],
    menus: [
      { id: "file", label: L2("File", "Arquivo", "Archivo"), items: () => fileMenu(m) },
      { id: "edit", label: L2("Edit", "Editar", "Editar"), items: () => ["undo", "redo", "-", "cut", "copy", "paste", "paste:values", "-", m.fill, m.clear, "-", "selectAll", "-", "find", "replace", "goto"] },
      { id: "view", label: L2("View", "Exibir", "Vista"), items: () => ["view:formulaBar", "view:gridlines", "view:sheetTabs", "statusbar", "-", m.freeze, "-", m.zoom, "-", "sheet:prev", "sheet:next", "-", m.theme, m.accent, m.toolbar] },
      { id: "insert", label: L2("Insert", "Inserir", "Insertar"), items: () => ["sheet:insert", "-", "function", m.autosum] },
      { id: "format", label: L2("Format", "Formatar", "Formato"), items: () => [m.number, m.text, m.color, m.fillColor, "-", m.align, m.merge, m.borders, "-", m.rows, m.cols, "-", "dlg:formatCells", "clear:formats"] },
      { id: "tools", label: L2("Tools", "Ferramentas", "Herramientas"), items: () => ["calc:now"] },
      { id: "help", label: L2("Help", "Ajuda", "Ayuda"), items: ["shortcuts", "about"] }
    ],
    groups: [
      // Desfazer/Refazer/Imprimir nunca recolhem (como no Google Planilhas); o zoom recolhe cedo
      { id: "history", label: L2("Undo & print", "Desfazer e imprimir", "Deshacer e imprimir"), icon: "undo", prio: 9, items: ["undo", "redo", "print"] },
      { id: "zoom", label: L2("Zoom", "Zoom", "Zoom"), icon: "zoom_in", prio: 3, items: [zoomItem(env)] },
      { id: "numfmt", label: L2("Number", "N\xFAmero", "N\xFAmero"), icon: "numbers", prio: 6, items: [
        "numfmt:currency",
        "numfmt:percent0",
        "decimal:dec",
        "decimal:inc",
        { menu: numberFormatMenu, id: "numfmt:more", label: L2("More formats", "Mais formatos", "M\xE1s formatos"), text: () => "123" }
      ] },
      { id: "font", label: L2("Font", "Fonte", "Fuente"), icon: "font_download", prio: 8, items: [fontWidget(env)] },
      { id: "size", label: L2("Font size", "Tamanho da fonte", "Tama\xF1o de fuente"), icon: "format_size", prio: 7, items: [sizeWidget(env, "steppers")] },
      { id: "textStyle", label: L2("Formatting", "Formata\xE7\xE3o", "Formato"), icon: "format_bold", prio: 9, items: [
        "bold",
        "italic",
        "strike",
        { split: "fontColor", menu: () => fontColorMenu(env, ctx) }
      ] },
      { id: "cells", label: L2("Cells", "C\xE9lulas", "Celdas"), icon: "format_color_fill", prio: 6, items: [
        { split: "fillColor", menu: () => fillColorMenu(env, ctx) },
        { split: "borders:bottom", menu: bordersMenu },
        { split: "merge:center", menu: mergeMenu }
      ] },
      { id: "align", label: L2("Alignment", "Alinhamento", "Alineaci\xF3n"), icon: "format_align_left", prio: 5, items: [
        { menu: () => ["align:left", "align:center", "align:right"], id: "align:menu", label: L2("Horizontal align", "Alinhamento horizontal", "Alineaci\xF3n horizontal"), icon: "format_align_left" },
        { menu: () => ["valign:top", "valign:center", "valign:bottom"], id: "valign:menu", label: L2("Vertical align", "Alinhamento vertical", "Alineaci\xF3n vertical"), icon: "vertical_align_bottom" },
        "wrap"
      ] },
      { id: "functions", label: L2("Functions", "Fun\xE7\xF5es", "Funciones"), icon: "functions", prio: 3, items: [{ split: "autosum", menu: autosumMenu }] },
      { id: "extras", label: L2("More tools", "Mais ferramentas", "M\xE1s herramientas"), icon: "more_horiz", prio: 0, items: [
        "underline",
        "grow",
        "shrink",
        "indent",
        "outdent",
        "freeze:panes",
        "view:gridlines",
        "col:autofit",
        "clear:formats",
        "find"
      ] }
    ]
  };
}
var large = (cmd) => ({ cmd, size: "large" });
function ribbonLayout(env, ctx) {
  const m = menus(env, ctx);
  return {
    qat: ["save", "undo", "redo"],
    title: titleWidget(env),
    tabs: [
      { id: "file", label: L2("File", "Arquivo", "Archivo"), groups: [], menu: () => fileMenu(m) },
      {
        id: "home",
        label: L2("Home", "P\xE1gina Inicial", "Inicio"),
        groups: [
          { id: "clipboard", label: L2("Clipboard", "\xC1rea de Transfer\xEAncia", "Portapapeles"), icon: "content_paste", prio: 3, cells: [
            { split: "paste", size: "large", menu: pasteMenu },
            { rows: [["cut"], ["copy"]] }
          ] },
          { id: "font", label: L2("Font", "Fonte", "Fuente"), icon: "text_format", prio: 8, launcher: "dlg:formatCells", cells: [
            { rows: [
              [fontWidget(env, 140), sizeWidget(env, "dropdown"), "grow", "shrink"],
              ["bold", "italic", "underline", "strike", { split: "borders:bottom", menu: bordersMenu }, { split: "fillColor", menu: () => fillColorMenu(env, ctx) }, { split: "fontColor", menu: () => fontColorMenu(env, ctx) }]
            ] }
          ] },
          { id: "alignment", label: L2("Alignment", "Alinhamento", "Alineaci\xF3n"), icon: "format_align_left", prio: 7, launcher: "dlg:formatCells", cells: [
            { rows: [
              ["valign:top", "valign:center", "valign:bottom", { cmd: "wrap", label: true }],
              ["align:left", "align:center", "align:right", "outdent", "indent", { split: "merge:center", menu: mergeMenu, label: true }]
            ] }
          ] },
          { id: "number", label: L2("Number", "N\xFAmero", "N\xFAmero"), icon: "numbers", prio: 6, launcher: "numfmt:custom", cells: [
            { rows: [
              [numberFormatWidget(env, 130)],
              ["numfmt:currency", "numfmt:percent0", "numfmt:comma", "decimal:inc", "decimal:dec"]
            ] }
          ] },
          { id: "cells", label: L2("Cells", "C\xE9lulas", "Celdas"), icon: "table_view", prio: 4, cells: [
            { menu: formatCellsMenu, id: "format:menu", label: L2("Format", "Formatar", "Formato"), icon: "tune", size: "large" }
          ] },
          { id: "editing", label: L2("Editing", "Edi\xE7\xE3o", "Edici\xF3n"), icon: "functions", prio: 5, cells: [
            { rows: [
              [{ split: "autosum", menu: autosumMenu, label: true }],
              [{ menu: fillMenu, id: "fill:menu", label: L2("Fill", "Preencher", "Rellenar"), icon: "arrow_forward", showLabel: true }],
              [{ menu: clearMenu, id: "clear:menu", label: L2("Clear", "Limpar", "Borrar"), icon: "ink_eraser", showLabel: true }]
            ] },
            { menu: findMenu, id: "find:menu", label: L2("Find & Select", "Localizar e Selecionar", "Buscar y seleccionar"), icon: "search", size: "large" }
          ] }
        ]
      },
      {
        id: "insert",
        label: L2("Insert", "Inserir", "Insertar"),
        groups: [
          { id: "sheets", label: L2("Sheets", "Planilhas", "Hojas"), icon: "add", prio: 5, cells: [large("sheet:insert")] },
          { id: "functions", label: L2("Functions", "Fun\xE7\xF5es", "Funciones"), icon: "functions", prio: 4, cells: [large("function"), { split: "autosum", menu: autosumMenu, size: "large" }] }
        ]
      },
      {
        id: "formulas",
        label: L2("Formulas", "F\xF3rmulas", "F\xF3rmulas"),
        groups: [
          { id: "library", label: L2("Function Library", "Biblioteca de Fun\xE7\xF5es", "Biblioteca de funciones"), icon: "functions", prio: 5, cells: [
            large("function"),
            { split: "autosum", menu: autosumMenu, size: "large" }
          ] },
          { id: "calculation", label: L2("Calculation", "C\xE1lculo", "C\xE1lculo"), icon: "calculate", prio: 4, cells: [large("calc:now")] }
        ]
      },
      {
        id: "view",
        label: L2("View", "Exibir", "Vista"),
        groups: [
          { id: "show", label: L2("Show", "Mostrar", "Mostrar"), icon: "visibility", prio: 5, cells: [
            { rows: [[{ cmd: "view:formulaBar", label: true }], [{ cmd: "view:gridlines", label: true }], [{ cmd: "view:sheetTabs", label: true }]] },
            { rows: [[{ cmd: "statusbar", label: true }]] }
          ] },
          { id: "zoom", label: L2("Zoom", "Zoom", "Zoom"), icon: "zoom_in", prio: 6, cells: [
            { menu: () => zoomMenu(env), id: "zoom", label: L2("Zoom", "Zoom", "Zoom"), icon: "zoom_in", size: "large" },
            large("zoom100"),
            { rows: [["zoomin"], ["zoomout"]] }
          ] },
          { id: "window", label: L2("Window", "Janela", "Ventana"), icon: "table_rows", prio: 4, cells: [
            { menu: freezeMenu, id: "freeze:menu", label: L2("Freeze Panes", "Congelar Pain\xE9is", "Inmovilizar paneles"), icon: "table_rows", size: "large" }
          ] },
          { id: "appearance", label: L2("Appearance", "Apar\xEAncia", "Apariencia"), icon: "palette", prio: 2, cells: [
            { menu: () => themeMenu(env), id: "theme", label: L2("Theme", "Tema", "Tema"), icon: "contrast", size: "large" },
            { menu: () => accentMenu(env, ctx), id: "accent", label: L2("Accent", "Destaque", "\xC9nfasis"), icon: "palette", size: "large" },
            { menu: () => ["toolbar:compact", "toolbar:ribbon"], id: "toolbarMode", label: L2("Toolbar", "Barra", "Barra"), icon: "toolbar", size: "large" }
          ] }
        ]
      },
      {
        id: "help",
        label: L2("Help", "Ajuda", "Ayuda"),
        groups: [
          { id: "help", label: L2("Help", "Ajuda", "Ayuda"), icon: "info", prio: 3, cells: [large("shortcuts"), large("about")] }
        ]
      }
    ]
  };
}

// ../../../sheet/packages/sheet/src/chrome-panels.ts
var T = {
  en: { nameBox: "Name Box", fx: "Insert function", formula: "Formula bar", cancel: "Cancel", enter: "Enter", sheets: "Sheets", zoom: "Zoom" },
  pt: { nameBox: "Caixa de Nome", fx: "Inserir fun\xE7\xE3o", formula: "Barra de f\xF3rmulas", cancel: "Cancelar", enter: "Inserir", sheets: "Planilhas", zoom: "Zoom" },
  es: { nameBox: "Cuadro de nombres", fx: "Insertar funci\xF3n", formula: "Barra de f\xF3rmulas", cancel: "Cancelar", enter: "Introducir", sheets: "Hojas", zoom: "Zoom" }
};
function iconButton(cls, id, title, icon) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = cls;
  b.dataset["a"] = id;
  b.title = title;
  b.setAttribute("aria-label", title);
  b.innerHTML = symbol(icon);
  b.addEventListener("mousedown", (e) => e.preventDefault());
  ripple(b);
  return b;
}
var FormulaBar = class {
  constructor(sheet, ctx, flash, invalidRef) {
    this.sheet = sheet;
    const L3 = pickLabels(ctx.lang, T);
    this.el = document.createElement("div");
    this.el.className = "us-formula";
    this.el.setAttribute("part", "formula-bar");
    this.name = document.createElement("input");
    this.name.className = "us-namebox";
    this.name.dataset["a"] = "namebox";
    this.name.spellcheck = false;
    this.name.title = L3.nameBox;
    this.name.setAttribute("aria-label", L3.nameBox);
    this.name.addEventListener("focus", () => this.name.select());
    this.name.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        const ref = this.name.value.trim();
        try {
          sheet.selectRange(ref);
          sheet.focus();
        } catch {
          flash(invalidRef(ref));
        }
      } else if (e.key === "Escape") {
        e.preventDefault();
        this.sync(true);
        sheet.focus();
      }
    });
    const sep = document.createElement("span");
    sep.className = "us-formula-sep";
    const fx = iconButton("uo-btn us-fx-btn", "fx", L3.fx, ICONS.fx);
    fx.addEventListener("click", () => {
      void ctx.registry.run("function");
    });
    this.input = document.createElement("input");
    this.input.className = "us-fx";
    this.input.dataset["a"] = "formula";
    this.input.spellcheck = false;
    this.input.setAttribute("aria-label", L3.formula);
    this.input.addEventListener("focus", () => {
      if (this.ghost) {
        this.input.value = "";
        this.ghost = false;
        this.input.classList.remove("us-ghost");
      }
    });
    this.input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        const r = sheet.setActiveCellText(this.input.value);
        if (r.ok) {
          sheet.focus();
          ctx.after();
        } else flash(`\u26A0 ${r.message}`);
      } else if (e.key === "Escape") {
        e.preventDefault();
        this.sync(true);
        sheet.focus();
      }
    });
    this.detachAc = sheet.attachFormulaBar(this.input);
    this.el.append(this.name, sep, fx, this.input);
  }
  sheet;
  el;
  name;
  input;
  detachAc;
  ghost = false;
  sync(force = false) {
    const root = this.el.getRootNode();
    const active = "activeElement" in root ? root.activeElement : null;
    const sel = this.sheet.getSheetNames().length ? this.sheet.getSelection() : null;
    if (force || active !== this.name) this.name.value = sel ? sel.range : "";
    if (force || active !== this.input) {
      const d = this.sheet.activeCellBarText();
      this.ghost = d.ghost;
      this.input.value = d.ghost ? d.formula : d.edit;
      this.input.classList.toggle("us-ghost", d.ghost);
    }
    this.input.disabled = !sel;
    this.name.disabled = !sel;
  }
  destroy() {
    this.detachAc();
    this.el.remove();
  }
};
var SheetTabs = class {
  constructor(sheet, ctx) {
    this.sheet = sheet;
    this.el = document.createElement("div");
    this.el.className = "us-tabs-row";
    this.el.setAttribute("part", "sheet-tabs");
    this.el.setAttribute("role", "tablist");
    const prev = renderItem("sheet:prev", ctx);
    const next = renderItem("sheet:next", ctx);
    this.list = document.createElement("div");
    this.list.className = "us-tabs";
    this.add = renderItem("sheet:insert", ctx);
    this.add.el.classList.add("us-tab-add");
    this.el.append(prev.el, next.el, this.list, this.add.el);
    this.items.push(prev, next, this.add);
  }
  sheet;
  el;
  list;
  add;
  names = "";
  active = -1;
  items = [];
  sync() {
    for (const r of this.items) r.sync();
    const names = this.sheet.getSheetNames();
    const key = names.join("\0");
    const active = this.sheet.activeSheet;
    if (key !== this.names) {
      this.names = key;
      this.list.replaceChildren(...names.map((n, i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "us-tab";
        b.dataset["sheet"] = String(i);
        b.setAttribute("role", "tab");
        b.textContent = n;
        b.title = n;
        b.addEventListener("mousedown", (e) => e.preventDefault());
        b.addEventListener("click", () => {
          this.sheet.selectSheet(i);
          this.sheet.focus();
        });
        ripple(b);
        return b;
      }));
      this.active = -1;
    }
    if (active !== this.active) {
      this.active = active;
      this.list.querySelectorAll(".us-tab").forEach((b, i) => {
        b.classList.toggle("uo-on", i === active);
        b.setAttribute("aria-selected", String(i === active));
        if (i === active) b.scrollIntoView?.({ block: "nearest", inline: "nearest" });
      });
    }
  }
};
var StatusBar = class {
  constructor(sheet, app, ctx) {
    this.sheet = sheet;
    this.app = app;
    const L3 = pickLabels(ctx.lang, T);
    this.el = document.createElement("div");
    this.el.className = "us-status-bar";
    this.el.setAttribute("part", "statusbar");
    this.status = document.createElement("span");
    this.status.className = "us-status";
    this.status.dataset["a"] = "status";
    this.status.setAttribute("role", "status");
    const sp = document.createElement("span");
    sp.className = "uo-spacer";
    this.stats = document.createElement("span");
    this.stats.className = "us-stats";
    this.stats.dataset["a"] = "stats";
    const zo = renderItem("zoomout", ctx);
    this.slider = document.createElement("input");
    this.slider.type = "range";
    this.slider.min = "40";
    this.slider.max = "300";
    this.slider.step = "5";
    this.slider.className = "us-zoom-slider";
    this.slider.dataset["a"] = "zoom:slider";
    this.slider.title = L3.zoom;
    this.slider.addEventListener("input", () => sheet.setZoom(Number(this.slider.value) / 100));
    this.slider.addEventListener("change", () => ctx.after());
    const zi = renderItem("zoomin", ctx);
    const pct = document.createElement("button");
    pct.type = "button";
    pct.className = "uo-btn us-zoom-pct";
    pct.dataset["a"] = "zoom";
    pct.title = L3.zoom;
    pct.addEventListener("mousedown", (e) => e.preventDefault());
    pct.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleMenu(pct, () => ZOOMS.map((z) => ({
        label: `${z}%`,
        checked: Math.round(sheet.getZoom() * 100) === z,
        onClick: () => {
          sheet.setZoom(z / 100);
          ctx.after();
        }
      })), ctx);
    });
    this.items.push(zo, zi, { el: pct, visible: () => true, sync: () => {
      pct.textContent = `${Math.round(sheet.getZoom() * 100)}%`;
    } });
    this.el.append(this.status, sp, this.stats, zo.el, this.slider, zi.el, pct);
  }
  sheet;
  app;
  el;
  status;
  stats;
  slider;
  items = [];
  flashTimer = 0;
  flashing = false;
  flash(msg) {
    window.clearTimeout(this.flashTimer);
    if (!msg) {
      this.flashing = false;
      this.sync();
      return;
    }
    this.flashing = true;
    this.status.textContent = msg;
    this.flashTimer = window.setTimeout(() => {
      this.flashing = false;
      this.sync();
    }, 2600);
  }
  sync() {
    const L3 = this.app.ui.L;
    if (!this.flashing) this.status.textContent = this.sheet.getSheetNames().length ? L3.ready : "";
    const s = this.sheet.getSheetNames().length ? this.sheet.selectionStats() : null;
    const parts = [];
    if (s && s.cells > 1 && s.count > 0) {
      if (s.average !== void 0) parts.push(`${L3.average}: ${this.sheet.formatStat(s.average)}`);
      parts.push(`${L3.count}: ${s.count}`);
      if (s.sum !== void 0) parts.push(`${L3.sum}: ${this.sheet.formatStat(s.sum)}`);
    }
    const text = parts.join("    ");
    if (this.stats.textContent !== text) this.stats.textContent = text;
    for (const r of this.items) r.sync();
    const root = this.el.getRootNode();
    if (root.activeElement !== this.slider) this.slider.value = String(Math.round(this.sheet.getZoom() * 100));
  }
};

// ../../../sheet/packages/sheet/src/chrome-labels.ts
var LABELS = {
  en: {
    untitled: "Book1",
    docTitle: "Workbook name (suggested when saving)",
    ready: "Ready",
    saved: "Saved",
    downloaded: (ext) => `Downloaded .${ext}`,
    exported: (kind) => `Exported as ${kind}`,
    generating: (kind) => `Generating ${kind}\u2026`,
    failed: (msg) => `\u26A0 Failed: ${msg}`,
    invalidFile: (name) => `\u26A0 "${name}" is not a valid workbook`,
    notWorkbook: (name) => `\u26A0 "${name}" doesn't look like a spreadsheet (.xlsx, .xlsm, .xls)`,
    readFailed: "Could not read the file",
    dropHere: "Drop the spreadsheet to open it",
    notFound: (q) => `"${q}" was not found`,
    replaced: (n) => n === 1 ? "1 replacement made" : `${n} replacements made`,
    invalidRef: (r) => `\u26A0 "${r}" is not a valid reference`,
    sum: "Sum",
    average: "Average",
    count: "Count",
    numCount: "Numerical Count",
    min: "Min",
    max: "Max",
    sheetAdded: (n) => `Sheet "${n}" inserted`,
    mergeLoses: "Merging cells only keeps the upper-left value and discards other values.",
    copied: "Copied \u2014 paste with Ctrl+V",
    clipboardBlocked: "Use Ctrl+V to paste from the clipboard",
    unsaved: "You have unsaved changes"
  },
  pt: {
    untitled: "Pasta1",
    docTitle: "Nome da pasta de trabalho (sugerido ao salvar)",
    ready: "Pronto",
    saved: "Salvo",
    downloaded: (ext) => `.${ext} baixado`,
    exported: (kind) => `Exportado como ${kind}`,
    generating: (kind) => `Gerando ${kind}\u2026`,
    failed: (msg) => `\u26A0 Falha: ${msg}`,
    invalidFile: (name) => `\u26A0 "${name}" n\xE3o \xE9 uma pasta de trabalho v\xE1lida`,
    notWorkbook: (name) => `\u26A0 "${name}" n\xE3o parece ser uma planilha (.xlsx, .xlsm, .xls)`,
    readFailed: "N\xE3o foi poss\xEDvel ler o arquivo",
    dropHere: "Solte a planilha para abrir",
    notFound: (q) => `"${q}" n\xE3o foi encontrado`,
    replaced: (n) => n === 1 ? "1 substitui\xE7\xE3o feita" : `${n} substitui\xE7\xF5es feitas`,
    invalidRef: (r) => `\u26A0 "${r}" n\xE3o \xE9 uma refer\xEAncia v\xE1lida`,
    sum: "Soma",
    average: "M\xE9dia",
    count: "Contagem",
    numCount: "Contagem Num\xE9rica",
    min: "M\xEDn",
    max: "M\xE1x",
    sheetAdded: (n) => `Planilha "${n}" inserida`,
    mergeLoses: "Mesclar c\xE9lulas s\xF3 mant\xE9m o valor superior esquerdo e descarta os outros valores.",
    copied: "Copiado \u2014 cole com Ctrl+V",
    clipboardBlocked: "Use Ctrl+V para colar da \xE1rea de transfer\xEAncia",
    unsaved: "H\xE1 altera\xE7\xF5es n\xE3o salvas"
  },
  es: {
    untitled: "Libro1",
    docTitle: "Nombre del libro (sugerido al guardar)",
    ready: "Listo",
    saved: "Guardado",
    downloaded: (ext) => `.${ext} descargado`,
    exported: (kind) => `Exportado como ${kind}`,
    generating: (kind) => `Generando ${kind}\u2026`,
    failed: (msg) => `\u26A0 Error: ${msg}`,
    invalidFile: (name) => `\u26A0 "${name}" no es un libro v\xE1lido`,
    notWorkbook: (name) => `\u26A0 "${name}" no parece ser una hoja de c\xE1lculo (.xlsx, .xlsm, .xls)`,
    readFailed: "No se pudo leer el archivo",
    dropHere: "Suelta la hoja de c\xE1lculo para abrirla",
    notFound: (q) => `No se encontr\xF3 "${q}"`,
    replaced: (n) => n === 1 ? "Se realiz\xF3 1 reemplazo" : `Se realizaron ${n} reemplazos`,
    invalidRef: (r) => `\u26A0 "${r}" no es una referencia v\xE1lida`,
    sum: "Suma",
    average: "Promedio",
    count: "Recuento",
    numCount: "Recuento num\xE9rico",
    min: "M\xEDn.",
    max: "M\xE1x.",
    sheetAdded: (n) => `Hoja "${n}" insertada`,
    mergeLoses: "Al combinar celdas, solo se conserva el valor superior izquierdo y se descartan los dem\xE1s valores.",
    copied: "Copiado \u2014 pega con Ctrl+V",
    clipboardBlocked: "Usa Ctrl+V para pegar desde el portapapeles",
    unsaved: "Tienes cambios sin guardar"
  }
};

// ../../../sheet/packages/sheet/src/chrome-dialogs.ts
var tx = (env, l) => l[env.lang] ?? l.en;
var num = (s) => parseFloat(s.replace(",", "."));
async function columnWidthDialog(env) {
  const cur = env.el.columnWidth();
  const v = await promptDialog({
    title: { en: "Column width", pt: "Largura da coluna", es: "Ancho de columna" },
    label: { en: "Column width:", pt: "Largura da coluna:", es: "Ancho de columna:" },
    value: fmtNum(env, cur),
    layer: env.layer,
    lang: env.lang
  });
  if (v === null) return;
  const w = num(v);
  if (!(w >= 0 && w <= 255)) {
    env.flash(tx(env, { en: "\u26A0 Enter a width between 0 and 255", pt: "\u26A0 Digite uma largura entre 0 e 255", es: "\u26A0 Escribe un ancho entre 0 y 255" }));
    return;
  }
  env.el.setColumnWidth(w);
  env.after();
}
async function rowHeightDialog(env) {
  const cur = env.el.rowHeightPt();
  const v = await promptDialog({
    title: { en: "Row height", pt: "Altura da linha", es: "Alto de fila" },
    label: { en: "Row height:", pt: "Altura da linha:", es: "Alto de fila:" },
    value: fmtNum(env, cur),
    layer: env.layer,
    lang: env.lang
  });
  if (v === null) return;
  const h = num(v);
  if (!(h >= 0 && h <= 409)) {
    env.flash(tx(env, { en: "\u26A0 Enter a height between 0 and 409", pt: "\u26A0 Digite uma altura entre 0 e 409", es: "\u26A0 Escribe un alto entre 0 y 409" }));
    return;
  }
  env.el.setRowHeight(h);
  env.after();
}
function fmtNum(env, n) {
  const s = String(Math.round(n * 100) / 100);
  return s.replace(".", uiDecimal(env.lang));
}
async function goToDialog(env) {
  const v = await promptDialog({
    title: { en: "Go to", pt: "Ir para", es: "Ir a" },
    label: { en: "Reference:", pt: "Refer\xEAncia:", es: "Referencia:" },
    value: env.el.getSelection().range,
    layer: env.layer,
    lang: env.lang
  });
  if (v === null || !v.trim()) return;
  try {
    env.el.selectRange(v.trim());
  } catch {
    env.flash(env.L.invalidRef(v.trim()));
    return;
  }
  env.after();
}
function field(label, input) {
  const box = document.createElement("label");
  box.className = "uo-field";
  const s = document.createElement("span");
  s.textContent = label;
  box.append(s, input);
  return box;
}
function check(label, on = false) {
  const el = document.createElement("label");
  el.className = "us-check";
  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = on;
  el.append(input, document.createTextNode(` ${label}`));
  return { el, input };
}
function select(options, value) {
  const s = document.createElement("select");
  for (const [v, l] of options) {
    const o = document.createElement("option");
    o.value = v;
    o.textContent = l;
    s.appendChild(o);
  }
  s.value = value;
  return s;
}
var findOpen = null;
function findDialog(env, replace) {
  if (findOpen) {
    findOpen.focus(replace);
    return;
  }
  const body = document.createElement("div");
  body.className = "us-find";
  const what = document.createElement("input");
  what.type = "text";
  what.dataset["a"] = "find:what";
  const withEl = document.createElement("input");
  withEl.type = "text";
  withEl.dataset["a"] = "find:with";
  const withField = field(tx(env, { en: "Replace with:", pt: "Substituir por:", es: "Reemplazar con:" }), withEl);
  const matchCase = check(tx(env, { en: "Match case", pt: "Diferenciar mai\xFAsculas de min\xFAsculas", es: "Coincidir may\xFAsculas y min\xFAsculas" }));
  const whole = check(tx(env, { en: "Match entire cell contents", pt: "Coincidir conte\xFAdo da c\xE9lula inteira", es: "Coincidir con el contenido de toda la celda" }));
  const within = select([["sheet", tx(env, { en: "Sheet", pt: "Planilha", es: "Hoja" })], ["book", tx(env, { en: "Workbook", pt: "Pasta de trabalho", es: "Libro" })]], "sheet");
  const lookIn = select([["formulas", tx(env, { en: "Formulas", pt: "F\xF3rmulas", es: "F\xF3rmulas" })], ["values", tx(env, { en: "Values", pt: "Valores", es: "Valores" })]], "formulas");
  const opts = document.createElement("div");
  opts.className = "us-find-opts";
  opts.append(field(tx(env, { en: "Within:", pt: "Em:", es: "Dentro de:" }), within), field(tx(env, { en: "Look in:", pt: "Examinar:", es: "Buscar en:" }), lookIn));
  const msg = document.createElement("div");
  msg.className = "us-find-msg";
  msg.setAttribute("role", "status");
  body.append(field(tx(env, { en: "Find what:", pt: "Localizar:", es: "Buscar:" }), what), withField, matchCase.el, whole.el, opts, msg);
  const options = () => ({
    matchCase: matchCase.input.checked,
    wholeCell: whole.input.checked,
    allSheets: within.value === "book",
    lookIn: lookIn.value
  });
  const setMode = (r) => {
    withField.hidden = !r;
    lookIn.disabled = r;
    if (r) lookIn.value = "formulas";
    h.el.querySelectorAll('[data-action="replace"],[data-action="replaceAll"]').forEach((b) => {
      b.hidden = !r;
    });
    h.setTitle(r ? { en: "Replace", pt: "Substituir", es: "Reemplazar" } : { en: "Find", pt: "Localizar", es: "Buscar" });
  };
  const h = openDialog({
    title: { en: "Find", pt: "Localizar", es: "Buscar" },
    body,
    layer: env.layer,
    lang: env.lang,
    modal: false,
    width: 470,
    actions: [
      { id: "replaceAll", label: { en: "Replace all", pt: "Substituir tudo", es: "Reemplazar todos" } },
      { id: "replace", label: { en: "Replace", pt: "Substituir", es: "Reemplazar" } },
      { id: "prev", label: { en: "Find previous", pt: "Localizar anterior", es: "Buscar anterior" } },
      { id: "next", label: { en: "Find next", pt: "Localizar pr\xF3xima", es: "Buscar siguiente" }, primary: true }
    ],
    onAction: (id) => {
      const q = what.value;
      if (!q) {
        what.focus();
        return false;
      }
      msg.textContent = "";
      if (id === "replaceAll") {
        const n = env.el.replaceAll(q, withEl.value, options());
        msg.textContent = n ? env.L.replaced(n) : env.L.notFound(q);
      } else {
        const r = id === "replace" ? env.el.replace(q, withEl.value, options()) : env.el.find(q, { ...options(), backwards: id === "prev" });
        if (!r) msg.textContent = env.L.notFound(q);
      }
      env.after();
      return false;
    }
  });
  Object.assign(h.el.style, { position: "fixed", inset: "120px 24px auto auto", margin: "0" });
  setMode(replace);
  findOpen = { focus: (r) => {
    setMode(r);
    what.focus();
    what.select();
  } };
  void h.result.then(() => {
    findOpen = null;
    env.el.focus();
  });
}
async function insertFunctionDialog(env) {
  const names = env.el.getFunctionNames();
  const body = document.createElement("div");
  body.className = "us-fn";
  const search = document.createElement("input");
  search.type = "text";
  search.placeholder = tx(env, { en: "Search for a function", pt: "Procure uma fun\xE7\xE3o", es: "Buscar una funci\xF3n" });
  const list = document.createElement("select");
  list.size = 12;
  list.className = "us-fn-list";
  const fill = () => {
    const q = search.value.trim().toUpperCase();
    const hits = names.filter((n) => !q || n.toUpperCase().includes(q)).slice(0, 400);
    list.replaceChildren(...hits.map((n) => {
      const o = document.createElement("option");
      o.value = n;
      o.textContent = n;
      return o;
    }));
    if (hits.length) list.selectedIndex = 0;
  };
  search.addEventListener("input", fill);
  search.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      list.focus();
    }
  });
  fill();
  body.append(field(tx(env, { en: "Search for a function:", pt: "Procure por uma fun\xE7\xE3o:", es: "Buscar una funci\xF3n:" }), search), list);
  let picked = "";
  const h = openDialog({
    title: { en: "Insert function", pt: "Inserir fun\xE7\xE3o", es: "Insertar funci\xF3n" },
    body,
    layer: env.layer,
    lang: env.lang,
    width: 380,
    actions: [{ id: "cancel", label: { en: "Cancel", pt: "Cancelar", es: "Cancelar" } }, { id: "ok", label: { en: "OK", pt: "OK", es: "Aceptar" }, primary: true }],
    onAction: (id) => {
      if (id === "ok") picked = list.value || (names.find((n) => n.toUpperCase() === search.value.trim().toUpperCase()) ?? "");
      return true;
    }
  });
  list.addEventListener("dblclick", () => {
    picked = list.value;
    h.close("ok");
  });
  if (await h.result === "ok" && picked) env.el.insertFunction(picked);
}
async function customNumberFormatDialog(env) {
  const v = await promptDialog({
    title: { en: "Custom number format", pt: "Formato de n\xFAmero personalizado", es: "Formato de n\xFAmero personalizado" },
    label: { en: "Type:", pt: "Tipo:", es: "Tipo:" },
    value: env.el.getCellFormat().numFmtCode,
    layer: env.layer,
    lang: env.lang
  });
  if (v === null || !v.trim()) return;
  env.el.setNumberFormat({ code: v.trim() });
  env.after();
}
var H_ALIGN = [
  ["general", { en: "General", pt: "Geral", es: "General" }],
  ["left", { en: "Left (Indent)", pt: "Esquerda (Recuo)", es: "Izquierda (sangr\xEDa)" }],
  ["center", { en: "Center", pt: "Centro", es: "Centro" }],
  ["right", { en: "Right (Indent)", pt: "Direita (Recuo)", es: "Derecha (sangr\xEDa)" }],
  ["fill", { en: "Fill", pt: "Preencher", es: "Rellenar" }],
  ["justify", { en: "Justify", pt: "Justificar", es: "Justificar" }],
  ["centerContinuous", { en: "Center Across Selection", pt: "Centralizar sele\xE7\xE3o", es: "Centrar en la selecci\xF3n" }],
  ["distributed", { en: "Distributed (Indent)", pt: "Distribu\xEDdo (Recuo)", es: "Distribuido (sangr\xEDa)" }]
];
var V_ALIGN = [
  ["top", { en: "Top", pt: "Superior", es: "Superior" }],
  ["center", { en: "Center", pt: "Centro", es: "Centro" }],
  ["bottom", { en: "Bottom", pt: "Inferior", es: "Inferior" }],
  ["justify", { en: "Justify", pt: "Justificar", es: "Justificar" }],
  ["distributed", { en: "Distributed", pt: "Distribu\xEDdo", es: "Distribuido" }]
];
var CATEGORIES = [
  ["general", { en: "General", pt: "Geral", es: "General" }],
  ["number", { en: "Number", pt: "N\xFAmero", es: "N\xFAmero" }],
  ["currency", { en: "Currency", pt: "Moeda", es: "Moneda" }],
  ["accounting", { en: "Accounting", pt: "Cont\xE1bil", es: "Contabilidad" }],
  ["shortDate", { en: "Date", pt: "Data", es: "Fecha" }],
  ["time", { en: "Time", pt: "Hora", es: "Hora" }],
  ["percent", { en: "Percentage", pt: "Porcentagem", es: "Porcentaje" }],
  ["fraction", { en: "Fraction", pt: "Fra\xE7\xE3o", es: "Fracci\xF3n" }],
  ["scientific", { en: "Scientific", pt: "Cient\xEDfico", es: "Cient\xEDfica" }],
  ["text", { en: "Text", pt: "Texto", es: "Texto" }],
  ["custom", { en: "Custom", pt: "Personalizado", es: "Personalizado" }]
];
async function formatCellsDialog(env, tab = "number") {
  const f = env.el.getCellFormat();
  const opt = (list) => list.map(([v, l]) => [v, tx(env, l)]);
  const curCat = categoryOf(f.numFmtCode);
  const catValue = curCat === "date" ? "shortDate" : curCat;
  const cat = select(opt(CATEGORIES), CATEGORIES.some(([v]) => v === catValue) ? catValue : "custom");
  const code = document.createElement("input");
  code.type = "text";
  code.value = f.numFmtCode;
  const codeField = field(tx(env, { en: "Type:", pt: "Tipo:", es: "Tipo:" }), code);
  const syncCode = () => {
    codeField.hidden = cat.value !== "custom";
  };
  cat.addEventListener("change", syncCode);
  syncCode();
  const numberPane = document.createElement("div");
  numberPane.className = "us-fmt-pane";
  numberPane.append(field(tx(env, { en: "Category:", pt: "Categoria:", es: "Categor\xEDa:" }), cat), codeField);
  const hal = select(opt(H_ALIGN), f.horizontal ?? "general");
  const val = select(opt(V_ALIGN), f.vertical ?? "bottom");
  const indent = document.createElement("input");
  indent.type = "number";
  indent.min = "0";
  indent.max = "250";
  indent.value = String(f.indent);
  const wrap = check(tx(env, { en: "Wrap text", pt: "Quebrar texto automaticamente", es: "Ajustar texto" }), f.wrap);
  const merge = check(tx(env, { en: "Merge cells", pt: "Mesclar c\xE9lulas", es: "Combinar celdas" }), f.merged);
  const alignPane = document.createElement("div");
  alignPane.className = "us-fmt-pane";
  alignPane.append(
    field(tx(env, { en: "Horizontal:", pt: "Horizontal:", es: "Horizontal:" }), hal),
    field(tx(env, { en: "Vertical:", pt: "Vertical:", es: "Vertical:" }), val),
    field(tx(env, { en: "Indent:", pt: "Recuo:", es: "Sangr\xEDa:" }), indent),
    wrap.el,
    merge.el
  );
  const fontName = document.createElement("input");
  fontName.type = "text";
  fontName.value = f.fontName;
  const size = document.createElement("input");
  size.type = "text";
  size.value = String(f.fontSize);
  size.setAttribute("list", "us-fmt-sizes");
  const sizes = document.createElement("datalist");
  sizes.id = "us-fmt-sizes";
  for (const s of FONT_SIZES) {
    const o = document.createElement("option");
    o.value = String(s);
    sizes.appendChild(o);
  }
  const bold = check(tx(env, { en: "Bold", pt: "Negrito", es: "Negrita" }), f.bold);
  const italic = check(tx(env, { en: "Italic", pt: "It\xE1lico", es: "Cursiva" }), f.italic);
  const underline = check(tx(env, { en: "Underline", pt: "Sublinhado", es: "Subrayado" }), f.underline);
  const strike = check(tx(env, { en: "Strikethrough", pt: "Tachado", es: "Tachado" }), f.strike);
  const color = document.createElement("input");
  color.type = "color";
  color.value = (f.color ?? "#000000").toLowerCase();
  const autoColor = check(tx(env, { en: "Automatic color", pt: "Cor autom\xE1tica", es: "Color autom\xE1tico" }), !f.color);
  color.addEventListener("input", () => {
    autoColor.input.checked = false;
  });
  const fontPane = document.createElement("div");
  fontPane.className = "us-fmt-pane";
  const styles = document.createElement("div");
  styles.className = "us-fmt-checks";
  styles.append(bold.el, italic.el, underline.el, strike.el);
  const colorRow = document.createElement("div");
  colorRow.className = "us-fmt-checks";
  colorRow.append(field(tx(env, { en: "Color:", pt: "Cor:", es: "Color:" }), color), autoColor.el);
  fontPane.append(field(tx(env, { en: "Font:", pt: "Fonte:", es: "Fuente:" }), fontName), field(tx(env, { en: "Size:", pt: "Tamanho:", es: "Tama\xF1o:" }), size), sizes, styles, colorRow);
  const fill = document.createElement("input");
  fill.type = "color";
  fill.value = (f.fill ?? "#ffffff").toLowerCase();
  const noFill = check(tx(env, { en: "No color", pt: "Sem cor", es: "Sin color" }), !f.fill);
  fill.addEventListener("input", () => {
    noFill.input.checked = false;
  });
  const fillPane = document.createElement("div");
  fillPane.className = "us-fmt-pane";
  fillPane.append(field(tx(env, { en: "Background color:", pt: "Cor do plano de fundo:", es: "Color de fondo:" }), fill), noFill.el);
  const tabs = dialogTabs([
    { id: "number", label: tx(env, { en: "Number", pt: "N\xFAmero", es: "N\xFAmero" }), body: numberPane },
    { id: "alignment", label: tx(env, { en: "Alignment", pt: "Alinhamento", es: "Alineaci\xF3n" }), body: alignPane },
    { id: "font", label: tx(env, { en: "Font", pt: "Fonte", es: "Fuente" }), body: fontPane },
    { id: "fill", label: tx(env, { en: "Fill", pt: "Preenchimento", es: "Relleno" }), body: fillPane }
  ], tab);
  const h = openDialog({
    title: { en: "Format cells", pt: "Formatar c\xE9lulas", es: "Formato de celdas" },
    body: tabs.el,
    layer: env.layer,
    lang: env.lang,
    width: 460,
    actions: [{ id: "cancel", label: { en: "Cancel", pt: "Cancelar", es: "Cancelar" } }, { id: "ok", label: { en: "OK", pt: "OK", es: "Aceptar" }, primary: true }]
  });
  if (await h.result !== "ok") return;
  const change = {};
  const catNow = cat.value;
  if (catNow === "custom") {
    if (code.value.trim() && code.value.trim() !== f.numFmtCode) change.numFmt = { code: code.value.trim() };
  } else if (catNow !== catValue) change.numFmt = catNow;
  const align = {};
  if (hal.value !== (f.horizontal ?? "general")) align.horizontal = hal.value;
  if (val.value !== (f.vertical ?? "bottom")) align.vertical = val.value;
  if (wrap.input.checked !== f.wrap) align.wrapText = wrap.input.checked;
  const ind = Math.max(0, Math.min(250, Math.floor(num(indent.value) || 0)));
  if (ind !== f.indent) align.indent = ind;
  if (Object.keys(align).length) change.align = align;
  const font = {};
  if (fontName.value.trim() && fontName.value.trim() !== f.fontName) font.name = fontName.value.trim();
  const sz = num(size.value);
  if (sz >= 1 && sz <= 409 && sz !== f.fontSize) font.size = Math.round(sz * 2) / 2;
  if (bold.input.checked !== f.bold) font.bold = bold.input.checked;
  if (italic.input.checked !== f.italic) font.italic = italic.input.checked;
  if (underline.input.checked !== f.underline) font.underline = underline.input.checked;
  if (strike.input.checked !== f.strike) font.strike = strike.input.checked;
  const newColor = autoColor.input.checked ? null : color.value.toUpperCase();
  if ((newColor ?? "") !== (f.color ?? "").toUpperCase()) font.color = newColor;
  if (Object.keys(font).length) change.font = font;
  const newFill = noFill.input.checked ? null : fill.value.toUpperCase();
  if ((newFill ?? "") !== (f.fill ?? "").toUpperCase()) change.fill = newFill;
  if (Object.keys(change).length) env.el.setFormat(change);
  if (merge.input.checked !== f.merged) {
    if (merge.input.checked) env.el.merge("cells");
    else env.el.unmerge();
  }
  env.after();
}
async function confirmMerge(env) {
  const r = await openDialog({
    title: { en: "Merge cells", pt: "Mesclar c\xE9lulas", es: "Combinar celdas" },
    icon: "warning",
    body: env.L.mergeLoses,
    layer: env.layer,
    lang: env.lang,
    actions: [{ id: "cancel", label: { en: "Cancel", pt: "Cancelar", es: "Cancelar" } }, { id: "ok", label: { en: "OK", pt: "OK", es: "Aceptar" }, primary: true }]
  }).result;
  return r === "ok";
}
function propertiesDialog(env, docName) {
  const p = env.el.getProperties();
  const rows = [
    [tx(env, { en: "File name", pt: "Nome do arquivo", es: "Nombre de archivo" }), `${docName}.xlsx`],
    [tx(env, { en: "Title", pt: "T\xEDtulo", es: "T\xEDtulo" }), p.title],
    [tx(env, { en: "Subject", pt: "Assunto", es: "Asunto" }), p.subject],
    [tx(env, { en: "Author", pt: "Autor", es: "Autor" }), p.creator],
    [tx(env, { en: "Last modified by", pt: "Modificado por", es: "Modificado por" }), p.lastModifiedBy],
    [tx(env, { en: "Created", pt: "Criado", es: "Creado" }), fmtDate(env, p.created)],
    [tx(env, { en: "Modified", pt: "Modificado", es: "Modificado" }), fmtDate(env, p.modified)],
    [tx(env, { en: "Application", pt: "Aplicativo", es: "Aplicaci\xF3n" }), p.application],
    [tx(env, { en: "Sheets", pt: "Planilhas", es: "Hojas" }), String(p.sheets.length) + (p.sheets.length ? ` (${p.sheets.join(", ")})` : "")]
  ];
  const table = document.createElement("table");
  table.className = "us-props";
  for (const [k, v] of rows) {
    if (!v) continue;
    const tr = document.createElement("tr");
    const th = document.createElement("th");
    th.textContent = k;
    const td = document.createElement("td");
    td.textContent = v;
    tr.append(th, td);
    table.appendChild(tr);
  }
  openDialog({ title: { en: "Properties", pt: "Propriedades", es: "Propiedades" }, body: table, layer: env.layer, lang: env.lang, width: 440 });
}
function fmtDate(env, iso) {
  if (!iso) return void 0;
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleString(uiLocale(env.lang));
}
function shortcutsDialog(env) {
  const grid = [
    ["Shift+\u2191\u2193\u2190\u2192", { en: "Extend the selection", pt: "Estender a sele\xE7\xE3o", es: "Extender la selecci\xF3n" }],
    ["Ctrl+\u2191\u2193\u2190\u2192", { en: "Move to the edge of the data", pt: "Ir at\xE9 a borda dos dados", es: "Ir al borde de los datos" }],
    ["Ctrl+Home \xB7 Ctrl+End", { en: "First / last used cell", pt: "Primeira / \xFAltima c\xE9lula usada", es: "Primera / \xFAltima celda usada" }],
    ["Ctrl+Space \xB7 Shift+Space", { en: "Select the column / row", pt: "Selecionar a coluna / linha", es: "Seleccionar la columna / fila" }],
    ["F2 \xB7 Enter", { en: "Edit the active cell", pt: "Editar a c\xE9lula ativa", es: "Editar la celda activa" }],
    ["Tab \xB7 Shift+Tab", { en: "Move right / left", pt: "Mover para a direita / esquerda", es: "Mover a la derecha / izquierda" }]
  ];
  const table = document.createElement("table");
  table.className = "us-props us-keys";
  const row = (k, label) => {
    const tr = document.createElement("tr");
    const th = document.createElement("th");
    th.textContent = label;
    const td = document.createElement("td");
    td.textContent = k;
    tr.append(th, td);
    table.appendChild(tr);
  };
  const seen = /* @__PURE__ */ new Set();
  for (const id of env.reg.ids()) {
    const c = env.reg.get(id);
    if (!c.shortcut || !env.reg.supported(id) || seen.has(c.shortcut)) continue;
    seen.add(c.shortcut);
    row(c.shortcut, env.reg.label(id));
  }
  for (const [k, l] of grid) row(k, tx(env, l));
  const box = document.createElement("div");
  box.className = "us-keys-box";
  box.appendChild(table);
  openDialog({ title: { en: "Keyboard shortcuts", pt: "Atalhos de teclado", es: "M\xE9todos abreviados de teclado" }, body: box, layer: env.layer, lang: env.lang, width: 520 });
}
function aboutDialog(env) {
  const box = document.createElement("div");
  box.className = "us-about";
  const b = document.createElement("b");
  b.textContent = "Universal Sheet";
  const p = document.createElement("p");
  p.textContent = tx(env, {
    en: "An .xlsx editor with a canvas grid faithful to Microsoft Excel. Part of Universal Office \u2014 MIT License.",
    pt: "Editor de .xlsx com a grade em canvas fiel ao Microsoft Excel. Parte do Universal Office \u2014 Licen\xE7a MIT.",
    es: "Editor de .xlsx con una cuadr\xEDcula en canvas fiel a Microsoft Excel. Parte de Universal Office \u2014 Licencia MIT."
  });
  box.append(b, p);
  openDialog({ title: { en: "About", pt: "Sobre", es: "Acerca de" }, body: box, layer: env.layer, lang: env.lang, width: 400 });
}

// ../../../sheet/packages/sheet/src/chrome.ts
if (!customElements.get("u-ripple")) await import("./ripple-JXGBWHPX.js").catch(() => void 0);
var CHROME_CSS = (
  /* css */
  `
/* isolation: os z-index internos ficam contidos no componente (n\xE3o cobrem a p\xE1gina) */
:host { isolation: isolate; --uo-font: var(--us-font, "Segoe UI", system-ui, -apple-system, sans-serif); }
/* UMA cor de fundo para barras, f\xF3rmulas, guias e status (como o Write e o Google
   Planilhas): --us-background (padr\xE3o --u-color-surface-container-low); a grade
   continua branca, como no Excel. Claro/escuro: tokens/light-dark(), pelo color-scheme. */
.us-topbar, .us-bottombar {
  --us-bg: var(--us-background, var(--u-color-surface-container-low, light-dark(#f4f3f7, #1b1b1f)));
  background: var(--uo-bar-bg, var(--us-bg)); color: var(--u-color-on-surface, light-dark(#1b1b1f, #e3e2e6));
}
.us-topbar > .uo-bar, .us-bottombar > .uo-bar { background: transparent; }
.us-topbar .uo-toolbar, .us-topbar .uo-ribbon-body {
  background: var(--uo-bar-container, light-dark(var(--u-color-surface-container, #efedf1), var(--u-color-surface-container-high, #292a2d)));
}
.us-topbar { border-bottom: 1px solid var(--u-color-outline-variant, light-dark(#c4c6d0, #44474f)); }
.us-bottombar { border-top: 1px solid var(--u-color-outline-variant, light-dark(#c4c6d0, #44474f)); }

/* camada flutuante (menus, popovers, di\xE1logos, avisos) */
.us-layer { position: absolute; top: 0; left: 0; width: 0; height: 0; z-index: 60; }

/* barra de f\xF3rmulas */
.us-formula {
  display: flex; align-items: center; gap: 6px; padding: 4px 12px 6px; font-family: var(--uo-font); font-size: 13px;
}
.us-formula[hidden] { display: none; }
.us-namebox, .us-fx {
  height: 28px; border: 1px solid var(--u-color-outline-variant, light-dark(#c4c6d0, #44474f)); border-radius: 8px;
  background: var(--u-color-surface-container-lowest, light-dark(#fff, #121316)); color: inherit; font: inherit; font-size: 13px;
  padding: 0 8px; outline: none; min-width: 0;
}
.us-namebox { width: 96px; flex: none; text-align: center; }
.us-fx { flex: 1 1 auto; font-family: var(--us-formula-font, Consolas, "Cascadia Mono", ui-monospace, monospace); }
.us-namebox:focus, .us-fx:focus { border-color: var(--u-color-primary, #2e8b4e); }
.us-fx.us-ghost { color: light-dark(#8a8a8a, #8f9099); }
.us-formula-sep { width: 1px; height: 20px; background: var(--u-color-outline-variant, light-dark(#c4c6d0, #44474f)); flex: none; }
.us-fx-btn { height: 28px; min-width: 28px; flex: none; }

/* guias das planilhas */
.us-tabs-row { display: flex; align-items: center; gap: 2px; padding: 2px 8px; min-height: 32px; font-family: var(--uo-font); font-size: 13px; }
.us-tabs-row[hidden] { display: none; }
.us-tabs { display: flex; align-items: stretch; gap: 2px; overflow-x: auto; scrollbar-width: none; min-width: 0; flex: 0 1 auto; }
.us-tabs::-webkit-scrollbar { display: none; }
.us-tab {
  position: relative; border: 0; background: transparent; color: var(--u-color-on-surface-variant, light-dark(#44474f, #c4c6d0));
  font: inherit; font-size: 13px; padding: 5px 14px; border-radius: 8px; cursor: pointer; white-space: nowrap; flex: none;
}
.us-tab:hover { background: var(--u-color-surface-container-highest, light-dark(#e3e2e6, #343538)); }
.us-tab.uo-on {
  color: var(--u-color-primary, #2e8b4e); font-weight: 600;
  background: color-mix(in srgb, var(--u-color-primary, #2e8b4e) 12%, transparent);
}
.us-tabs-row .uo-btn { height: 28px; min-width: 28px; }
.us-tabs-row .uo-ic { width: 18px; height: 18px; }

/* barra de status */
.us-status-bar {
  display: flex; align-items: center; gap: 4px; padding: 2px 12px; min-height: 28px;
  font-family: var(--uo-font); font-size: 12.5px; color: var(--u-color-on-surface-variant, light-dark(#44474f, #c4c6d0));
  border-top: 1px solid color-mix(in srgb, var(--u-color-outline-variant, #c4c6d0) 60%, transparent);
}
.us-status, .us-stats { font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.us-stats { margin-right: 12px; white-space: pre; }
.us-status-bar .uo-btn { height: 24px; min-width: 24px; }
.us-status-bar .uo-ic { width: 18px; height: 18px; }
.us-zoom-slider { width: 120px; accent-color: var(--u-color-primary, #2e8b4e); }
.us-zoom-pct { min-width: 46px !important; font-variant-numeric: tabular-nums; font-size: 12.5px !important; }
@media (max-width: 560px) { .us-zoom-slider, .us-stats { display: none; } }

/* di\xE1logos */
.us-find, .us-fn, .us-fmt-pane { display: flex; flex-direction: column; gap: 10px; }
.us-find-opts, .us-fmt-checks { display: flex; gap: 12px; flex-wrap: wrap; align-items: flex-end; }
.us-find-opts .uo-field { flex: 1 1 0; }
.us-find-msg { min-height: 18px; font-size: 12.5px; color: var(--u-color-on-surface-variant, #44474f); }
.us-check { display: flex; align-items: center; gap: 6px; font-size: 13px; cursor: pointer; }
.us-fn-list {
  width: 100%; border: 1px solid var(--u-color-outline-variant, #c4c6d0); border-radius: 8px; padding: 4px;
  background: var(--u-color-surface-container-lowest, light-dark(#fff, #121316)); color: inherit; font: inherit; font-size: 13px;
}
.us-fmt-pane input[type=color] { width: 56px; height: 32px; padding: 2px; border-radius: 8px; border: 1px solid var(--u-color-outline-variant, #c4c6d0); background: transparent; }
.us-props { border-collapse: collapse; width: 100%; font-size: 13px; }
.us-props th { text-align: left; font-weight: 500; color: var(--u-color-on-surface-variant, #44474f); padding: 4px 16px 4px 0; vertical-align: top; white-space: nowrap; }
.us-props td { padding: 4px 0; overflow-wrap: anywhere; }
.us-keys td { font-family: Consolas, ui-monospace, monospace; font-size: 12px; white-space: nowrap; text-align: right; }
.us-keys-box { max-height: min(60vh, 520px); overflow: auto; }
.us-about p { margin: 8px 0 0; line-height: 1.5; font-size: 13px; }

/* arrastar e soltar */
.us-drop {
  position: fixed; inset: 12px; z-index: 900; display: grid; place-items: center; pointer-events: none;
  border: 3px dashed var(--u-color-primary, #2e8b4e); border-radius: 16px; font: 500 20px var(--uo-font);
  color: var(--u-color-primary, #2e8b4e); background: color-mix(in srgb, var(--u-color-primary, #2e8b4e) 10%, transparent);
}
.us-drop[hidden] { display: none; }
`
);
var GRID_KEYS = /* @__PURE__ */ new Set(["Ctrl+Z", "Ctrl+Y", "Ctrl+A", "Ctrl+C", "Ctrl+X", "Ctrl+V", "Delete", "Ctrl+PageUp", "Ctrl+PageDown"]);
var APP_SHORTCUTS = /* @__PURE__ */ new Set(["open", "save", "saveAs", "print", "find", "replace", "goto"]);
var ALIASES = { F5: "goto", "Ctrl+Shift+F": "dlg:formatCells", "Ctrl+Shift+P": "dlg:formatCells" };
var lastFocused = null;
function isField(t2) {
  if (!(t2 instanceof HTMLElement)) return false;
  if (t2.isContentEditable) return true;
  return /^(INPUT|TEXTAREA|SELECT)$/.test(t2.tagName);
}
function comboOf(e) {
  const code = e.code ?? "";
  let k = code.startsWith("Key") ? code.slice(3) : code.startsWith("Digit") ? code.slice(5) : { Equal: "=", Minus: "-", Backquote: "`", BracketLeft: "[", BracketRight: "]", Slash: "/", Space: "Space", Enter: "Enter", Delete: "Delete", PageUp: "PageUp", PageDown: "PageDown" }[code] ?? e.key;
  if (/^F\d+$/.test(e.key)) k = e.key;
  return `${e.ctrlKey || e.metaKey ? "Ctrl+" : ""}${e.altKey ? "Alt+" : ""}${e.shiftKey ? "Shift+" : ""}${k}`;
}
var SheetChrome = class {
  constructor(el, topEl, bottomEl, opts) {
    this.el = el;
    this.topEl = topEl;
    this.bottomEl = bottomEl;
    this.root = topEl.getRootNode();
    this.lang = opts.lang;
    this.L = pickLabels(opts.lang, LABELS);
    ensureBarStyles(this.root);
    if (!this.root.querySelector("style[data-us-chrome]")) {
      const s = document.createElement("style");
      s.dataset["usChrome"] = "";
      s.textContent = CHROME_CSS;
      this.root.appendChild(s);
    }
    this.layer = this.root.querySelector(".us-layer") ?? this.makeLayer();
    this.layer.replaceChildren();
    const app = this.app = appFor(el);
    app.ui = { L: this.L, layer: this.layer, flash: (m) => this.flash(m), sync: () => this.sync() };
    if (!app.title || app.title === LABELS.en.untitled || app.title === LABELS.pt.untitled || app.title === LABELS.es.untitled) app.title = this.L.untitled;
    app.attach();
    app.bindHost();
    bindHostFonts(hostOf(el));
    const savedTheme = app.prefs.get("theme");
    if (savedTheme && !el.hasAttribute("theme")) el.setAttribute("theme", savedTheme);
    this.applyTheme();
    this.reg = new CommandRegistry(opts.lang);
    this.reg.afterRun = () => this.after();
    this.ctx = { registry: this.reg, lang: opts.lang, layer: this.layer, after: () => this.after() };
    registerSheetCommands(this.reg, el, app, this.ctl());
    const contributions = opts.contributions ?? [];
    for (const c of contributions) if (c.commands?.length) this.reg.add(...c.commands);
    const hidden = new Set(el.hiddenCommands);
    this.reg.hide(hidden);
    const env = { el, app, ctl: this.ctl(), root: this.root, applyTheme: () => {
      this.applyTheme();
      this.sync();
    } };
    topEl.replaceChildren();
    bottomEl.replaceChildren();
    if (opts.topbar) {
      this.bar = this.mode() === "ribbon" ? createRibbon(topEl, hideInRibbon(extendRibbon(ribbonLayout(env, this.ctx), contributions), hidden), this.ctx) : createCompactBar(topEl, hideInCompact(extendCompact(compactLayout(env, this.ctx), contributions), hidden), this.ctx);
      if (!hidden.has("view:formulaBar") && !hidden.has("formulaBar")) {
        this.formula = new FormulaBar(el, this.ctx, (m) => this.flash(m), (r) => this.L.invalidRef(r));
        this.formula.el.hidden = app.prefs.get("formulaBar") === "0";
        topEl.appendChild(this.formula.el);
      }
      this.bindDocumentFeatures();
    }
    if (opts.bottombar) {
      if (!hidden.has("view:sheetTabs") && !hidden.has("sheetTabs")) {
        this.tabs = new SheetTabs(el, this.ctx);
        this.tabs.el.hidden = app.prefs.get("sheetTabs") === "0";
        bottomEl.appendChild(this.tabs.el);
      }
      this.status = new StatusBar(el, app, this.ctx);
      bottomEl.appendChild(this.status.el);
    }
    this.bindEvents();
    const mo = new MutationObserver((recs) => {
      if (recs.some((r) => r.attributeName === "accent")) {
        this.applyTheme();
        this.sync();
      }
    });
    mo.observe(el, { attributes: true, attributeFilter: ["accent"] });
    this.ac.signal.addEventListener("abort", () => mo.disconnect());
    this.syncNow();
  }
  el;
  topEl;
  bottomEl;
  ac = new AbortController();
  root;
  app;
  reg;
  ctx;
  layer;
  L;
  lang;
  bar = null;
  formula = null;
  tabs = null;
  status = null;
  raf = 0;
  makeLayer() {
    const l = document.createElement("div");
    l.className = "us-layer";
    for (const t2 of ["mousedown", "mouseup", "click", "dblclick", "contextmenu", "keydown", "keyup", "keypress", "wheel", "paste", "copy", "cut"]) {
      l.addEventListener(t2, (e) => e.stopPropagation(), { passive: t2 === "wheel" });
    }
    this.root.appendChild(l);
    return l;
  }
  mode() {
    const a = this.el.getAttribute("toolbar");
    if (a === "ribbon" || a === "compact") return a;
    return this.app.prefs.get("toolbar") === "ribbon" ? "ribbon" : "compact";
  }
  dialogEnv() {
    return { el: this.el, layer: this.layer, lang: this.lang, L: this.L, reg: this.reg, flash: (m) => this.flash(m), after: () => this.after() };
  }
  ctl() {
    const d = () => this.dialogEnv();
    return {
      flash: (m) => this.flash(m),
      find: (replace) => findDialog(d(), replace),
      goTo: () => {
        void goToDialog(d());
      },
      formatCells: (tab) => {
        void formatCellsDialog(d(), tab);
      },
      customNumberFormat: () => {
        void customNumberFormatDialog(d());
      },
      columnWidth: () => {
        void columnWidthDialog(d());
      },
      rowHeight: () => {
        void rowHeightDialog(d());
      },
      insertFunction: () => {
        void insertFunctionDialog(d());
      },
      properties: () => propertiesDialog(d(), this.app.docName),
      shortcuts: () => shortcutsDialog(d()),
      about: () => aboutDialog(d()),
      merge: (kind) => {
        void (async () => {
          if (this.el.mergeLosesData() && !await confirmMerge(d())) return;
          this.el.merge(kind);
          this.after();
        })();
      },
      copy: (cut) => {
        const text = cut ? this.el.cut() : this.el.copy();
        void navigator.clipboard?.writeText(text).catch(() => {
        });
      },
      paste: (valuesOnly) => {
        const opts = { valuesOnly };
        const internal = () => {
          if (this.el.hasClipboard) this.el.paste(void 0, opts);
          else this.flash(this.L.clipboardBlocked);
          this.after();
        };
        if (valuesOnly || !navigator.clipboard?.readText) {
          internal();
          return;
        }
        void navigator.clipboard.readText().then((t2) => {
          if (t2) {
            this.el.paste(t2, opts);
            this.after();
          } else internal();
        }, internal);
      },
      insertSheet: () => {
        try {
          this.flash(this.L.sheetAdded(this.el.addSheet()));
        } catch (e) {
          this.flash(this.L.failed(String(e)));
        }
        this.after();
      },
      toolbarMode: () => this.mode(),
      setToolbarMode: (m) => {
        this.app.prefs.set("toolbar", m);
        this.el.setAttribute("toolbar", m);
      },
      formulaBarOn: () => !!this.formula && !this.formula.el.hidden,
      toggleFormulaBar: () => {
        if (!this.formula) return;
        this.formula.el.hidden = !this.formula.el.hidden;
        this.app.prefs.set("formulaBar", this.formula.el.hidden ? "0" : "1");
      },
      sheetTabsOn: () => !!this.tabs && !this.tabs.el.hidden,
      toggleSheetTabs: () => {
        if (!this.tabs) return;
        this.tabs.el.hidden = !this.tabs.el.hidden;
        this.app.prefs.set("sheetTabs", this.tabs.el.hidden ? "0" : "1");
      }
    };
  }
  /** Paleta do destaque e a cor dos controles da janela (Electron). */
  applyTheme() {
    applyTheme(this.el, this.root, this.app.accent, this.app.explicitAccent);
    this.titleTheme();
    this.el.repaint();
  }
  /** Cor dos controles da janela (Electron): o tema e o fundo da linha de título. */
  titleTheme() {
    const host = hostOf(this.el);
    if (!host?.setTitleTheme) return;
    const bg = typeof getComputedStyle === "function" ? cssHex(getComputedStyle(this.topEl).backgroundColor) : void 0;
    host.setTitleTheme(this.el.effectiveTheme === "dark", bg);
  }
  /** Depois de qualquer ação: foco de volta à grade (se não abriu painel/diálogo) e sincroniza. */
  after() {
    if (this.ac.signal.aborted) return;
    const a = this.root.activeElement;
    const inLayer = !!a && this.layer.contains(a);
    const inField = !!a && (this.topEl.contains(a) || this.bottomEl.contains(a)) && isField(a);
    if (!isMenuOpen()) closePopover();
    if (!inLayer && !inField && !isMenuOpen() && !this.root.querySelector("dialog[open]")) this.el.focus();
    this.sync();
  }
  /** Um sync por quadro, venha de onde vier (seleção, edição, ações). */
  sync() {
    if (this.raf || this.ac.signal.aborted) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.syncNow();
    });
  }
  syncNow() {
    this.app.bindHost();
    this.topEl.classList.toggle("uo-wco", !!hostOf(this.el)?.windowControlsOverlay);
    this.bar?.sync();
    this.formula?.sync();
    this.tabs?.sync();
    this.status?.sync();
  }
  flash(msg) {
    if (this.status) this.status.flash(msg);
    else if (msg) showToast(this.layer, msg);
  }
  setNotice(notice) {
    this.bar?.setNotice(notice?.el ?? null, notice?.tone);
  }
  destroy() {
    this.ac.abort();
    cancelAnimationFrame(this.raf);
    closeMenus();
    closePopover();
    closeDialogs(this.layer);
    this.bar?.destroy();
    this.formula?.destroy();
    this.layer.replaceChildren();
    this.topEl.classList.remove("uo-wco");
    this.topEl.replaceChildren();
    this.bottomEl.replaceChildren();
    if (this.app.ui?.layer === this.layer) this.app.detach();
  }
  // ───── eventos ─────
  bindEvents() {
    const { el } = this;
    const signal = this.ac.signal;
    const resync = () => this.sync();
    for (const t2 of ["us-selection", "us-change", "us-zoom", "us-edit"]) el.addEventListener(t2, resync, { signal });
    el.addEventListener("us-entry-error", ((e) => {
      if (e.detail.message) this.flash(`\u26A0 ${e.detail.message}`);
    }), { signal });
    el.addEventListener("us-theme-change", () => {
      this.titleTheme();
      this.sync();
    }, { signal });
    el.addEventListener("focusin", () => {
      lastFocused = new WeakRef(el);
    }, { signal });
  }
  /** Recursos de documento só com a barra superior: atalhos, menu de contexto, arrastar e soltar. */
  bindDocumentFeatures() {
    const { el } = this;
    const signal = this.ac.signal;
    const byShortcut = /* @__PURE__ */ new Map();
    for (const id of this.reg.ids()) {
      const sc = this.reg.get(id).shortcut;
      if (sc && !GRID_KEYS.has(sc)) byShortcut.set(sc, id);
    }
    for (const [k, id] of Object.entries(ALIASES)) if (!byShortcut.has(k)) byShortcut.set(k, id);
    const run = (e, id) => {
      e.preventDefault();
      e.stopPropagation();
      void this.reg.run(id);
    };
    el.addEventListener("keydown", (e) => {
      if (e.defaultPrevented) return;
      const path = e.composedPath();
      if (path.includes(this.layer)) return;
      const id = byShortcut.get(comboOf(e));
      if (!id || !this.reg.supported(id)) return;
      if (isField(path[0]) && !APP_SHORTCUTS.has(id)) return;
      run(e, id);
    }, { signal });
    document.addEventListener("keydown", (e) => {
      if (e.defaultPrevented) return;
      const path = e.composedPath();
      if (path.some((n) => n instanceof HTMLElement && n.localName === "universal-sheet")) return;
      if (isField(path[0])) return;
      const id = byShortcut.get(comboOf(e));
      if (!id || !APP_SHORTCUTS.has(id) || !this.reg.supported(id)) return;
      const last = lastFocused?.deref();
      const mine = last?.isConnected ? last === el : document.querySelectorAll("universal-sheet[topbar]").length === 1;
      if (mine) run(e, id);
    }, { signal });
    el.addEventListener("contextmenu", (e) => {
      const path = e.composedPath();
      if (path.some((n) => n === this.topEl || n === this.bottomEl || n === this.layer)) return;
      if (isField(path[0])) return;
      e.preventDefault();
      const items = [
        "cut",
        "copy",
        "paste",
        "paste:values",
        "-",
        "function",
        "-",
        "clear:contents",
        "clear:formats",
        "-",
        { id: "ctx:merge", label: { en: "Merge", pt: "Mesclar", es: "Combinar" }, icon: "cell_merge", submenu: ["merge:center", "merge:across", "merge:cells", "merge:off"] },
        { id: "ctx:rows", label: { en: "Rows", pt: "Linhas", es: "Filas" }, icon: "table_rows", submenu: ["row:height", "row:autofit", "-", "row:hide", "row:unhide"] },
        { id: "ctx:cols", label: { en: "Columns", pt: "Colunas", es: "Columnas" }, icon: "view_column", submenu: ["col:width", "col:autofit", "-", "col:hide", "col:unhide"] },
        "-",
        "dlg:formatCells"
      ];
      openMenu(items, { x: e.clientX, y: e.clientY }, { lang: this.lang, registry: this.reg, layer: this.layer, onClose: () => this.after() });
    }, { signal });
    const overlay = document.createElement("div");
    overlay.className = "us-drop";
    overlay.hidden = true;
    overlay.textContent = this.L.dropHere;
    this.layer.appendChild(overlay);
    let depth = 0;
    const hasFiles = (e) => !!e.dataTransfer?.types?.includes("Files");
    const opens = () => !el.hasAttribute("nofiledrop");
    el.addEventListener("dragenter", (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      overlay.hidden = !opens();
    }, { signal });
    el.addEventListener("dragleave", (e) => {
      if (!hasFiles(e)) return;
      if (--depth <= 0) {
        depth = 0;
        overlay.hidden = true;
      }
    }, { signal });
    el.addEventListener("dragover", (e) => {
      if (hasFiles(e)) e.preventDefault();
    }, { signal });
    el.addEventListener("drop", (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      overlay.hidden = true;
      const files = [...e.dataTransfer?.files ?? []];
      const ev = new CustomEvent("us-file-drop", { detail: { files }, cancelable: true, bubbles: true, composed: true });
      el.dispatchEvent(ev);
      if (ev.defaultPrevented || !opens() || !files[0]) return;
      const f = files[0];
      void (async () => {
        const bytes = new Uint8Array(await f.arrayBuffer());
        if (!looksLikeWorkbook(f.name, bytes)) {
          this.flash(this.L.notWorkbook(f.name));
          return;
        }
        await this.app.openBytes(bytes, f.name);
        this.sync();
      })();
    }, { signal });
  }
};
function cssHex(color) {
  const m = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/.exec(color ?? "");
  if (!m || m[4] !== void 0 && Number(m[4]) < 1) return void 0;
  return `#${[m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}
var chromes = /* @__PURE__ */ new WeakMap();
function setupChrome(el, topbarEl, bottombarEl, opts) {
  chromes.get(el)?.destroy();
  const c = new SheetChrome(el, topbarEl, bottombarEl, opts);
  chromes.set(el, c);
  return { sync: () => c.sync(), setNotice: (n) => c.setNotice(n) };
}
function teardownChrome(el) {
  chromes.get(el)?.destroy();
  chromes.delete(el);
}
export {
  CHROME_CSS,
  barKit,
  comboOf,
  setupChrome,
  teardownChrome
};
/*! Bundled license information:

@material/material-color-utilities/utils/math_utils.js:
@material/material-color-utilities/utils/color_utils.js:
@material/material-color-utilities/hct/viewing_conditions.js:
@material/material-color-utilities/hct/cam16.js:
@material/material-color-utilities/hct/hct_solver.js:
@material/material-color-utilities/hct/hct.js:
@material/material-color-utilities/blend/blend.js:
@material/material-color-utilities/palettes/tonal_palette.js:
@material/material-color-utilities/palettes/core_palette.js:
@material/material-color-utilities/quantize/lab_point_provider.js:
@material/material-color-utilities/quantize/quantizer_wsmeans.js:
@material/material-color-utilities/quantize/quantizer_map.js:
@material/material-color-utilities/quantize/quantizer_wu.js:
@material/material-color-utilities/quantize/quantizer_celebi.js:
@material/material-color-utilities/scheme/scheme.js:
@material/material-color-utilities/scheme/scheme_android.js:
@material/material-color-utilities/score/score.js:
@material/material-color-utilities/utils/string_utils.js:
@material/material-color-utilities/utils/image_utils.js:
@material/material-color-utilities/utils/theme_utils.js:
@material/material-color-utilities/index.js:
  (**
   * @license
   * Copyright 2021 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *      http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@material/material-color-utilities/contrast/contrast.js:
@material/material-color-utilities/dynamiccolor/dynamic_color.js:
@material/material-color-utilities/dynamiccolor/variant.js:
@material/material-color-utilities/dynamiccolor/material_dynamic_colors.js:
@material/material-color-utilities/dynamiccolor/dynamic_scheme.js:
@material/material-color-utilities/scheme/scheme_expressive.js:
@material/material-color-utilities/scheme/scheme_fruit_salad.js:
@material/material-color-utilities/scheme/scheme_monochrome.js:
@material/material-color-utilities/scheme/scheme_neutral.js:
@material/material-color-utilities/scheme/scheme_rainbow.js:
@material/material-color-utilities/scheme/scheme_tonal_spot.js:
@material/material-color-utilities/scheme/scheme_vibrant.js:
  (**
   * @license
   * Copyright 2022 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *      http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@material/material-color-utilities/dislike/dislike_analyzer.js:
@material/material-color-utilities/dynamiccolor/contrast_curve.js:
@material/material-color-utilities/dynamiccolor/tone_delta_pair.js:
@material/material-color-utilities/temperature/temperature_cache.js:
@material/material-color-utilities/scheme/scheme_content.js:
@material/material-color-utilities/scheme/scheme_fidelity.js:
  (**
   * @license
   * Copyright 2023 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *      http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)
*/
