<template>
  <div ref="root" class="qbk" :class="[`qbk--${layout}`, `qbk--days-${daysLook}`, { 'qbk--bk': BK }]" :style="vars">
    <div v-if="title" class="qbk__title" :class="titleText.class" :style="titleText.style">{{ title }}</div>

    <!-- The server draws the frame only: free times load in the browser (they change every minute). -->
    <div v-if="!mounted || loading" class="qbk__card qbk__loading" aria-hidden="true"><span /><span /><span /></div>
    <div v-else-if="!info || !info.enabled || !list.length" class="qbk__card qbk__closed" :class="bodyText.class" :style="bodyText.style">
      {{ problem || t('Booking isn\'t open right now. Please check back soon.') }}
    </div>

    <!-- Before a second booking: the one they already have, to move it instead (2026-12-27: a client who meant to
         move her appointment booked another one). -->
    <section v-else-if="askFirst" class="qbk__card qbk__mine" :aria-label="t('You already have an appointment')">
      <b class="qbk__done-h" :class="titleText.class">{{ mine.length > 1 ? t('You already have appointments') : t('You already have an appointment') }}</b>
      <div v-for="b in mine" :key="b.id" class="qbk__mrow">
        <span class="qbk__metext"><b>{{ b.service }}</b><small>{{ mineWhen(b) }}<template v-if="b.status === 'requested'"> · {{ t('Waiting for the store') }}</template></small></span>
        <router-link class="qbk__mini qbk__mgo" :to="mineLink(b)">{{ b.can_move ? t('Move it') : t('Open it') }}</router-link>
      </div>
      <p class="qbk__note">{{ t('To change the time, move it instead of booking a new one.') }}</p>
      <button type="button" class="qbk__link qbk__another" @click="askedMine = true">{{ t('Book another appointment') }}</button>
    </section>

    <template v-else>
      <ol class="qbk__steps" :aria-label="t('Steps')">
        <li v-for="(s, n) in stepNames" :key="s.key" :class="{ on: step === s.key, done: n < stepIndex }" :aria-current="step === s.key ? 'step' : null" :tabindex="step === s.key ? -1 : null">{{ s.label }}</li>
      </ol>

      <!-- 1. The service -->
      <div v-if="step === 'service'" class="qbk__services">
        <button v-for="s in list" :key="s.id" type="button" class="qbk__card qbk__svc" @click="chooseService(s)">
          <span v-if="s.image" class="qbk__pic" :style="{ backgroundImage: `url(${s.image})` }" />
          <span class="qbk__svc-text">
            <b :class="titleText.class">{{ s.name }}</b>
            <small>{{ facts(s) }}</small>
            <span v-if="d.show_description !== false && s.description" class="qbk__desc" :class="bodyText.class" :style="bodyText.style">{{ s.description }}</span>
          </span>
          <span class="qbk__go" aria-hidden="true"><span class="qbk__flip">›</span></span>
        </button>
        <!-- Phase 6a: packages (punch cards) customers can buy here. -->
        <template v-if="packages.length">
          <b class="qbk__subh">{{ t('Packages') }}</b>
          <div v-for="p in packages" :key="`p${p.id}`" class="qbk__card qbk__pkg">
            <div class="qbk__pkg-row">
              <span class="qbk__svc-text">
                <b :class="titleText.class">{{ p.name }}</b>
                <small>{{ tn('{n} session', '{n} sessions', p.sessions) }} · {{ money(p.price) }}<template v-if="p.days"> · {{ t('good for {n} days', { n: p.days }) }}</template></small>
                <small v-if="p.service_names?.length">{{ p.service_names.join(', ') }}</small>
              </span>
              <button v-if="p.buy && buying?.id !== p.id" type="button" class="qbk__mini" @click="startBuy(p)">{{ t('Buy') }}</button>
            </div>
            <form v-if="buying?.id === p.id" class="qbk__form qbk__buy" @submit.prevent="buy">
              <q-input v-model="buyForm.name" :for="fid('bname')" :label="t('Full name')" outlined dense autocomplete="name" maxlength="190" />
              <q-input v-model="buyForm.email" :for="fid('bemail')" :label="t('Email')" type="email" outlined dense autocomplete="email" maxlength="190" />
              <q-input v-model="buyForm.phone" :for="fid('bphone')" :label="t('Phone')" type="tel" outlined dense autocomplete="tel" maxlength="40" class="qbk__ltr" />
              <p class="qbk__note">{{ t('We\'ll email you the package code. Use it when you book: the session is already paid.') }}</p>
              <p v-if="problem" class="qbk__problem" role="alert">{{ problem }}</p>
              <button type="submit" class="qbk__cta" :disabled="busy">{{ busy ? t('One moment…') : t('Continue to payment: {amount}', { amount: money(p.price) }) }}</button>
              <button type="button" class="qbk__link" @click="buying = null">{{ t('Back') }}</button>
            </form>
          </div>
        </template>
      </div>

      <!-- 2. Day and time -->
      <div v-else-if="step === 'time'" class="qbk__grid">
        <div class="qbk__card">
          <div class="qbk__sum">
            <span v-if="BK" class="qbk__sumtick" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>
            <span v-else-if="svc.image" class="qbk__pic" :style="{ backgroundImage: `url(${svc.image})` }" />
            <div><b>{{ svc.name }}</b><small>{{ facts(svc) }}</small></div>
            <button v-if="!fixedService" type="button" class="qbk__link" @click="backToServices">{{ t('Change') }}</button>
          </div>

          <!-- Who with: the service's staff (and "Anyone available" when the owner offers it). -->
          <b v-if="BK && svc.staff?.length > 1" class="qbk__h3" aria-hidden="true">{{ t('Book with') }}</b>
          <div v-if="svc.staff?.length > 1" class="qbk__staff" role="radiogroup" :aria-label="t('Book with')">
            <button v-if="svc.anyone" type="button" role="radio" class="qbk__who" :class="{ on: who === 0 }" :aria-checked="who === 0" @click="pickWho(0)">
              <i class="qbk__face">✦</i><span>{{ t('Anyone available') }}</span>
            </button>
            <button v-for="p in svc.staff" :key="p.id" type="button" role="radio" class="qbk__who" :class="{ on: who === p.id }" :aria-checked="who === p.id" :title="p.bio || null" @click="pickWho(p.id)">
              <i class="qbk__face" :style="p.photo ? { backgroundImage: `url(${p.photo})` } : null">{{ p.photo ? '' : p.name.charAt(0) }}</i><span>{{ p.name }}</span>
            </button>
          </div>
          <p v-else-if="svc.staff?.length === 1" class="qbk__note qbk__with">{{ t('With {name}', { name: svc.staff[0].name }) }}</p>

          <!-- Phase 6a: add-ons and services added to the same visit (back to back). -->
          <div v-if="extras.length" class="qbk__extras" role="group" :aria-label="t('Add to your visit')">
            <b class="qbk__xh" aria-hidden="true">{{ t('Add to your visit') }}</b>
            <div class="qbk__xlist">
              <button v-for="x in extras" :key="x.key" type="button" class="qbk__extra" :class="{ on: parts.includes(x.key) }" :aria-pressed="parts.includes(x.key)" @click="togglePart(x.key)">
                <span class="qbk__xcheck" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path :d="parts.includes(x.key) ? 'M5 12.5l4.5 4.5L19 7.5' : 'M12 6v12M6 12h12'" /></svg></span>
                <span class="qbk__xtext"><b>{{ x.name }}</b><small v-if="addsText(x)">{{ addsText(x) }}</small></span>
              </button>
            </div>
          </div>
          <b v-if="BK" class="qbk__h3" aria-hidden="true">{{ t('When') }}</b>

          <div class="qbk__mon-h">
            <button type="button" class="qbk__arrow" :aria-label="t('Previous month')" :disabled="!canBack" @click="shiftMonth(-1)"><span class="qbk__flip">‹</span></button>
            <b>{{ monthLabel }}</b>
            <button type="button" class="qbk__arrow" :aria-label="t('Next month')" @click="shiftMonth(1)"><span class="qbk__flip">›</span></button>
          </div>
          <div class="qbk__mon">
            <div class="qbk__days" role="group" :aria-label="monthLabel">
              <span v-for="w in weekdays" :key="w" class="qbk__wd" aria-hidden="true">{{ w }}</span>
              <span v-for="n in lead" :key="`l${n}`" />
              <button
                v-for="c in cells" :key="c.ymd" type="button" class="qbk__day"
                :class="{ on: c.ymd === date, open: c.open, shut: grey && !c.open && !c.past }" :disabled="!c.open" :aria-pressed="c.ymd === date" :aria-label="c.label"
                @click="date = c.ymd"
              >{{ c.n }}</button>
            </div>
          </div>
          <!-- Phones: a row of days that scrolls sideways. -->
          <div class="qbk__strip">
            <template v-if="loadingTimes && !openCells.length"><span v-for="n in 6" :key="`k${n}`" class="qbk__sday qbk__skel" aria-hidden="true" /></template>
            <template v-for="c in stripCells" :key="`s${c.ymd}`">
              <span v-if="c.mark" class="qbk__smark" aria-hidden="true">{{ c.mark }}</span>
              <button
                type="button" class="qbk__sday" :class="{ on: c.ymd === date, shut: !c.open }" :disabled="!c.open" :aria-pressed="c.ymd === date" :aria-label="c.label"
                @click="date = c.ymd"
              ><small>{{ c.wd }}</small><b>{{ c.n }}</b></button>
            </template>
            <!-- More days: the row never just ends (owner, 2026-11-26: one or two days left looked like nothing to book). -->
            <button v-if="!loadingTimes" type="button" class="qbk__sday qbk__snext" @click="shiftMonth(nextMonthLoaded ? 2 : 1)">
              <small>{{ t('Next month') }}</small><b><span class="qbk__flip">›</span></b>
            </button>
          </div>
          <p v-if="loadingTimes" class="qbk__sr" role="status">{{ t('Looking for free times…') }}</p>
          <p v-else-if="!openCells.length && !(daysLook === 'row' && stripCells.length)" class="qbk__note">{{ t('No free times this month.') }} <button type="button" class="qbk__link" @click="shiftMonth(1)">{{ t('Next month') }}</button></p>
          <p v-if="zoneNote" class="qbk__note">{{ zoneNote }}</p>
        </div>

        <div class="qbk__card">
          <b v-if="!(loadingTimes && !daySlots.length)" class="qbk__dayname">{{ dateLabel }}</b>
          <template v-if="loadingTimes && !daySlots.length">
            <span class="qbk__skel qbk__skel-line" aria-hidden="true" />
            <span class="qbk__skel qbk__skel-part" aria-hidden="true" />
            <div class="qbk__times" aria-hidden="true"><span v-for="n in 8" :key="`t${n}`" class="qbk__time qbk__skel" /></div>
          </template>
          <template v-else-if="date && daySlots.length">
            <template v-for="g in groups" :key="g.key">
              <div v-if="g.slots.length" class="qbk__part">{{ g.label }}</div>
              <div v-if="g.slots.length" class="qbk__times">
                <button v-for="s in g.slots" :key="s.start" type="button" class="qbk__time" :class="{ on: slot?.start === s.start, shut: s.taken }" :disabled="s.taken" :aria-pressed="slot?.start === s.start" @click="slot = s">
                  {{ s.time }}<small v-if="s.left != null && !s.taken">{{ tn('{n} place left', '{n} places left', s.left) }}</small>
                </button>
              </div>
            </template>
          </template>
          <p v-else-if="date" class="qbk__note">{{ t('No free times on this day.') }}</p>
          <div v-if="slot && svc.capacity > 1 && svc.max_seats > 1" class="qbk__seats">
            <label :for="fid('seats')">{{ t('Places') }}</label>
            <select :id="fid('seats')" v-model.number="seats" class="qbk__select">
              <option v-for="n in Math.min(svc.max_seats, slot.left || 1)" :key="n" :value="n">{{ n }}</option>
            </select>
          </div>
          <p v-if="problem && !wl" class="qbk__problem" role="alert">{{ problem }}</p>
          <button type="button" class="qbk__cta" :class="{ 'qbk__cta--stick': slot }" :disabled="!slot || busy" @click="takeTime">{{ busy ? t('One moment…') : BK && slot ? t('Continue') + ' · ' + chosenText : t('Continue') }}</button>
          <p v-if="BK" class="qbk__fine"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z" /></svg><span>{{ t('No sign-up and no password. We send a confirmation with a link to change or cancel.') }}</span></p>
          <!-- Phase 6a: a full time or day → the waitlist. -->
          <button v-if="waitlistOn && !wl && !wlDone" type="button" class="qbk__link qbk__wl-open" @click="openWaitlist">{{ t('Full? Join the waitlist') }}</button>
          <p v-if="wlDone" class="qbk__note qbk__wl-done" role="status">{{ wlDone }}</p>
          <form v-if="wl" class="qbk__form qbk__wl" @submit.prevent="joinWaitlist">
            <b>{{ t('Join the waitlist') }}</b>
            <p class="qbk__note">{{ t('We\'ll tell you as soon as a place opens up.') }}</p>
            <div class="qbk__q">
              <label :for="fid('wl-day')">{{ t('Day') }}</label>
              <input :id="fid('wl-day')" v-model="wl.date" class="qbk__select" type="date" :min="todayYmd" @change="loadTaken">
            </div>
            <div class="qbk__q">
              <label :for="fid('wl-time')">{{ t('Time') }}</label>
              <select :id="fid('wl-time')" v-model="wl.start" class="qbk__select">
                <option value="">{{ t('Any time that day') }}</option>
                <option v-for="s in wl.taken" :key="s.start" :value="s.start">{{ s.time }}</option>
              </select>
            </div>
            <q-input v-model="wl.name" :for="fid('wl-name')" :label="t('Full name')" outlined dense autocomplete="name" maxlength="190" />
            <q-input v-model="wl.email" :for="fid('wl-email')" :label="t('Email')" type="email" outlined dense autocomplete="email" maxlength="190" />
            <q-input v-model="wl.phone" :for="fid('wl-phone')" :label="t('Phone (for a text message)')" type="tel" outlined dense autocomplete="tel" maxlength="40" class="qbk__ltr" />
            <input v-model="wl.website" class="qbk__hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
            <p v-if="problem" class="qbk__problem" role="alert">{{ problem }}</p>
            <button type="submit" class="qbk__cta" :disabled="busy">{{ busy ? t('One moment…') : t('Join the waitlist') }}</button>
            <button type="button" class="qbk__link" @click="wl = null; problem = ''">{{ t('Back') }}</button>
          </form>
        </div>
      </div>

      <!-- 3. The form -->
      <form v-else-if="step === 'details'" class="qbk__card qbk__form" @submit.prevent="submit">
        <div class="qbk__hold">
          <span>{{ t('We\'re keeping {when} for you', { when: chosenText }) }}</span>
          <b class="qbk__clock">{{ clock }}</b>
          <button type="button" class="qbk__link" @click="backToTimes">{{ t('Change') }}</button>
        </div>
        <!-- Who it's for: the person behind a personal link (details masked, the server knows them), or people this phone remembers. -->
        <div v-if="mode === 'link'" class="qbk__me">
          <span class="qbk__face" aria-hidden="true">{{ (invite.name || '?').charAt(0) }}</span>
          <span class="qbk__metext"><b>{{ invite.name }}</b><small v-if="invite.phone"><bdi dir="ltr">{{ invite.phone }}</bdi></small><small v-if="invite.email"><bdi dir="ltr">{{ invite.email }}</bdi></small></span>
          <button type="button" class="qbk__link" @click="otherDetails">{{ t('Use other details') }}</button>
        </div>
        <template v-else-if="mode === 'saved'">
          <div v-if="people.length > 1" class="qbk__people" role="radiogroup" :aria-label="t('Who is the booking for?')">
            <b class="qbk__h3" aria-hidden="true">{{ t('Who is the booking for?') }}</b>
            <button v-for="p in people" :key="p.name" type="button" role="radio" class="qbk__me qbk__person" :class="{ on: p === person }" :aria-checked="p === person" @click="usePerson(p)">
              <span class="qbk__face" aria-hidden="true">{{ p.name.charAt(0) }}</span>
              <span class="qbk__metext"><b>{{ p.name }}</b><small><bdi dir="ltr">{{ p.phone }}</bdi></small></span>
            </button>
          </div>
          <div v-else class="qbk__me">
            <span class="qbk__face" aria-hidden="true">{{ person.name.charAt(0) }}</span>
            <span class="qbk__metext"><b>{{ person.name }}</b><small><bdi dir="ltr">{{ person.phone }}</bdi></small><small><bdi dir="ltr">{{ person.email }}</bdi></small></span>
          </div>
          <div class="qbk__melinks">
            <button type="button" class="qbk__link" @click="editPerson">{{ t('Change details') }}</button>
            <button type="button" class="qbk__link" @click="someoneElse">{{ t('It\'s for someone else') }}</button>
            <button type="button" class="qbk__link" @click="forgetPerson">{{ t('Forget on this phone') }}</button>
          </div>
        </template>
        <q-input v-if="mode === 'form'" ref="nameField" v-model="form.name" :for="fid('name')" :label="t('Full name')" outlined dense autocomplete="name" maxlength="190" />
        <q-input v-if="mode === 'form' || (mode === 'link' && !invite.has.email)" v-model="form.email" :for="fid('email')" :label="t('Email')" type="email" outlined dense autocomplete="email" maxlength="190" />
        <q-input v-if="mode === 'form' || (mode === 'link' && !invite.has.phone)" v-model="form.phone" :for="fid('phone')" :label="t('Phone')" type="tel" outlined dense autocomplete="tel" maxlength="40" class="qbk__ltr" />
        <q-input v-if="svc.place.type === 'customer'" v-model="form.address" :for="fid('address')" :label="t('Address')" outlined dense autocomplete="street-address" maxlength="255" />
        <template v-for="q in svc.questions" :key="q.id">
          <q-input v-if="q.type === 'text'" v-model="form.answers[q.id]" :for="fid(q.id)" :label="q.label + (q.required ? ' *' : '')" outlined dense maxlength="300" />
          <q-input v-else-if="q.type === 'textarea'" v-model="form.answers[q.id]" :for="fid(q.id)" :label="q.label + (q.required ? ' *' : '')" type="textarea" autogrow outlined dense maxlength="2000" />
          <div v-else-if="q.type === 'choice'" class="qbk__q">
            <label :for="fid(q.id)">{{ q.label }}{{ q.required ? ' *' : '' }}</label>
            <select :id="fid(q.id)" v-model="form.answers[q.id]" class="qbk__select">
              <option value="">{{ t('Choose') }}</option>
              <option v-for="o in q.options" :key="o" :value="o">{{ o }}</option>
            </select>
          </div>
          <label v-else class="qbk__check"><input :id="fid(q.id)" v-model="form.answers[q.id]" type="checkbox"> <span>{{ q.label }}</span></label>
        </template>
        <!-- People never see this field; bots fill it in. -->
        <input v-model="form.website" class="qbk__hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
        <!-- Phase 6a: a package code pays for the session. -->
        <!-- Only when the business has a package (an older backend sends no pass_codes: shown as before). -->
        <div v-if="info?.pass_codes !== false || pass || passCode" class="qbk__passbox">
          <button v-if="!passOpen && !pass" type="button" class="qbk__link" @click="passOpen = true">{{ t('Have a package code?') }}</button>
          <div v-else-if="!pass" class="qbk__passrow">
            <q-input v-model="passCode" :for="fid('pass')" :label="t('Package code')" outlined dense maxlength="12" class="qbk__ltr qbk__passin" autocomplete="off" />
            <button type="button" class="qbk__mini" :disabled="busy || passCode.trim().length < 8" @click="checkPass">{{ t('Use it') }}</button>
          </div>
          <p v-if="pass" class="qbk__passok">✓ {{ t('Paid with your package "{name}"', { name: pass.package }) }} · {{ tn('{n} session left after this', '{n} sessions left after this', Math.max(0, pass.left - 1)) }} <button type="button" class="qbk__link" @click="pass = null; passCode = ''">{{ t('Don\'t use it') }}</button></p>
          <p v-if="passProblem" class="qbk__problem" role="alert">{{ passProblem }}</p>
        </div>
        <div class="qbk__total">
          <span>{{ visitName }} · {{ chosenText }}</span>
          <b v-if="pass">{{ partsPrice ? t('To pay there: {amount}', { amount: money(partsPrice * seats) }) : t('Paid with your package') }}</b>
          <b v-else-if="paid || payOnline">{{ t('To pay now: {amount}', { amount: money(visitDue * seats) }) }}</b>
          <b v-else-if="visitPrice && d.show_prices !== false">{{ money(visitPrice * seats) }}<small v-if="svc.pay === 'there'"> · {{ t('paid there') }}</small></b>
        </div>
        <!-- Phase 6b: birthday and "send me news" (when the business asks), the rules before booking, the form. -->
        <div v-if="info.care?.birthday" class="qbk__q">
          <label :for="fid('bday')">{{ t('Birthday (optional)') }}</label>
          <input :id="fid('bday')" v-model="form.birthday" type="date" class="qbk__select" dir="ltr" max="2030-12-31">
        </div>
        <!-- The one box for news, offers and "time to book again" (the store / platform writes the sentence and keeps it as proof); never ticked ahead. Older backends: the old box. -->
        <label v-if="info.care?.news" v-show="info.care.news.show" class="qbk__check"><input :id="fid('news')" v-model="form.news" type="checkbox"> <span>{{ info.care.news.text }}</span></label>
        <label v-else-if="info.care?.consent" class="qbk__check"><input :id="fid('careok')" v-model="form.care_ok" type="checkbox"> <span>{{ t('Send me news and a birthday greeting (you can stop any time)') }}</span></label>
        <div v-if="svc.policy?.length" class="qbk__policy">
          <b>{{ t('Good to know') }}</b>
          <ul><li v-for="(line, i) in svc.policy" :key="i">{{ line }}</li></ul>
        </div>
        <label v-if="mode === 'form' && rememberable" class="qbk__check"><input :id="fid('remember')" v-model="remember" type="checkbox"> <span>{{ t('Remember my details on this phone for next time') }}</span></label>
        <button v-if="mode === 'form' && people.length" type="button" class="qbk__link qbk__back" @click="usePerson(people[0])">{{ t('Back to the saved details') }}</button>
        <p v-if="info.terms" class="qbk__note">{{ info.terms }}</p>
        <p v-if="problem" class="qbk__problem" role="alert">{{ problem }}</p>
        <BookingFormFill v-if="needForm" :form="needForm" :busy="busy" :problem="formProblem" :submit-label="paid || payOnline ? t('Sign and continue') : t('Sign and book')" @submit="signAndBook" />
        <button v-if="!needForm" type="submit" class="qbk__cta" :disabled="busy">{{ busy ? t('One moment…') : paid || payOnline ? t('Continue to payment') : svc.approval ? t('Ask for this time') : (d.button_text || t('Book')) }}</button>
        <p v-if="svc.approval" class="qbk__note">{{ t('We confirm each booking ourselves. We\'ll keep the time for you until we answer.') }}</p>
      </form>

      <!-- 4. Done -->
      <div v-else-if="step === 'done'" class="qbk__card qbk__done" role="status">
        <div class="qbk__tick" aria-hidden="true">✓</div>
        <b class="qbk__done-h" :class="titleText.class">{{ done?.status === 'requested' ? t('Request sent') : t('You\'re booked!') }}</b>
        <p v-if="done?.status === 'requested'" class="qbk__note">{{ t('We\'re keeping the time for you. You\'ll get an email when it\'s confirmed.') }}</p>
        <p v-if="done?.staff">{{ t('With {name}', { name: done.staff }) }}</p>
        <p>{{ visitName }} · {{ chosenText }}</p>
        <p v-if="done?.pass" class="qbk__note">{{ t('Paid with your package "{name}"', { name: done.pass.package }) }} · {{ tn('{n} session left', '{n} sessions left', done.pass.left) }}</p>
        <p v-if="doneText" class="qbk__desc" :class="bodyText.class" :style="bodyText.style">{{ doneText }}</p>
        <p class="qbk__note">{{ t('We emailed the details to {email}.', { email: form.email || invite?.email || '' }) }}<template v-if="form.news">{{ ' ' + t('We\'ll tell you when there\'s something new.') }}</template></p>
        <div v-if="done?.status !== 'requested'" class="qbk__adds">
          <span>{{ t('Add to your calendar:') }}</span>
          <a v-if="done?.google" :href="done.google" target="_blank" rel="noopener">Google</a>
          <a v-if="done?.outlook" :href="done.outlook" target="_blank" rel="noopener">Outlook</a>
          <a v-if="done?.ics" :href="done.ics">{{ t('Apple / other') }}</a>
        </div>
        <router-link v-if="formLink" class="qbk__cta qbk__formlink" :to="formLink">{{ t('Fill in "{name}" now', { name: done.form.name }) }}</router-link>
        <router-link v-if="manageLink" class="qbk__link" :to="manageLink">{{ t('Move or cancel') }}</router-link>
        <button type="button" class="qbk__link" @click="again">{{ t('Book another time') }}</button>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n, currentLocale } from 'src/i18n/index.js'
import { resolveGlobalColor } from 'src/utils/resolve-global-color.js'
import { inkOn } from 'src/utils/on-color.js'
import { textStyle, tsKeys } from 'src/utils/text-style.js'
import { useFieldIds } from 'src/utils/field-id.js'
import { fetchProductById } from 'src/api/woocommerce.js'
import { bookingApi, failText, moneyText, shopperZone } from 'src/composables/useBooking.js'
import cart from 'src/stores/cart.js'
import { headerOffset } from 'src/composables/useAnchorSpy.js'
import { canRemember, dropPerson, loadPeople, savePerson } from 'src/utils/booking-people.js'
import { dropBooking, knownBookings, noteBooking } from 'src/utils/booking-mine.js'
import { useAccount } from 'src/composables/useAccount.js'
import { isEditorMode } from 'src/utils/config-loader.js'
import BookingFormFill from 'components/booking/BookingFormFill.vue'

/**
 * "Booking" (Store builder; Appointments): a service (or a list to choose from),
 * a month with the days that have free times, the times, then the form. Free and
 * pay-there services are booked here; paid ones go through the checkout (the time
 * is held while they pay). Everything after the frame loads in the browser, from
 * the block's own mounted flag (never the page's).
 */
const props = defineProps({ data: { type: Object, default: () => ({}) }, blockId: { type: String, default: '' } })
const { t, tn } = useI18n()
// Openly Bookings' booking page (aura QWOO_APP=book): the booking card of the prototype (bookings-proto-v2).
const BK = process.env.QWOO_APP === 'book'
const fid = useFieldIds()
const router = useRouter()
const d = computed(() => props.data?.data || {})
const title = computed(() => String(d.value.title ?? '').trim())
const pick = (v) => (v && typeof v === 'object' ? (v.desktop || 'side') : (v || 'side'))
const layout = computed(() => (pick(d.value.layout) === 'stack' ? 'stack' : 'side'))
// Days: "auto" (a month calendar on computers, a row of days on phones), "calendar" or "row" everywhere.
const daysLook = computed(() => (['calendar', 'row'].includes(d.value.days_look) ? d.value.days_look : BK ? 'row' : 'auto'))
const titleText = computed(() => textStyle(d.value, tsKeys('title')))
const bodyText = computed(() => textStyle(d.value, tsKeys('text')))
const vars = computed(() => {
  const v = {}
  const accent = resolveGlobalColor(d.value.accent || 'global:secondary')
  if (accent) v['--qbk-accent'] = accent
  // Text on the chosen day / time / button: readable on the owner's colour (was always white).
  const onAccent = inkOn(d.value.accent || 'global:secondary')
  if (onAccent) v['--qbk-on'] = onAccent
  const bg = resolveGlobalColor(d.value.card_bg)
  if (bg) v['--qbk-card'] = bg
  const line = resolveGlobalColor(d.value.border_color)
  if (line) v['--qbk-line'] = line
  const shut = resolveGlobalColor(d.value.taken_bg)
  if (shut) v['--qbk-shut'] = shut
  return v
})

const mounted = ref(false)
const loading = ref(true)
const info = ref(null)
const problem = ref('')
const busy = ref(false)
const fixedService = computed(() => Number(d.value.service_id) || 0)
// "Days And Times You Can't Book": hide (only free times) or grey (taken times and closed days shown, not choosable).
const grey = computed(() => d.value.taken_look === 'grey')
const list = computed(() => {
  const all = info.value?.services || []
  if (fixedService.value) return all.filter((s) => s.id === fixedService.value)
  const group = String(d.value.category || '').trim().toLowerCase()
  return all.filter((s) => !s.hidden && (!group || s.category.toLowerCase() === group))
})
const svc = ref(null)
const step = ref('service')
// Keyboard and screen readers: the button pressed goes away with its step, so focus moves to
// the new step's name in the steps row (only after the visitor did something in the block).
let acted = false
const markActed = () => { acted = true }
watch(step, () => {
  if (!acted || step.value === 'done') return
  nextTick(() => root.value?.querySelector('.qbk__steps li.on')?.focus({ preventScroll: true }))
})
onMounted(() => {
  root.value?.addEventListener('pointerdown', markActed)
  root.value?.addEventListener('keydown', markActed)
})
// A new step starts at the block's top (it can be taller or shorter than the last one),
// unless it's already there (just below a header that stays on screen).
const root = ref(null)
let quiet = true
let topCheck = 0
// More than a few pixels off: moves the page so the block's top sits under the header.
function toTop(smooth) {
  const el = root.value
  if (!el || typeof window === 'undefined') return
  const off = headerOffset()
  const top = el.getBoundingClientRect().top
  if (Math.abs(top - off) < 24) return
  window.scrollTo({ top: Math.max(0, top + window.scrollY - off), behavior: smooth ? 'smooth' : 'auto' })
}
watch(step, () => {
  if (quiet) return
  nextTick(() => {
    let smooth = true
    try { smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { /* old browser */ }
    toTop(smooth)
    // The block changes height while the new step loads (free times), which can cut a
    // smooth scroll short: once it's had time to finish, finish the move.
    clearTimeout(topCheck)
    topCheck = setTimeout(() => toTop(false), 900)
  })
})
/* Phase 6a: add-ons and services added to the visit (one booking, the times and prices added up). */
const parts = ref([])
const extras = computed(() => {
  const s = svc.value
  if (!s || (s.capacity || 1) > 1) return []
  return [
    ...(s.addons || []).map((a) => ({ key: a.id, name: a.name, minutes: a.minutes, price: a.price })),
    ...(info.value?.services || []).filter((x) => x.id !== s.id && x.together && !x.hidden && (x.capacity || 1) === 1).map((x) => ({ key: `s${x.id}`, name: x.name, minutes: x.duration, price: x.price })),
  ]
})
const chosenExtras = computed(() => extras.value.filter((x) => parts.value.includes(x.key)))
const partsPrice = computed(() => chosenExtras.value.reduce((a, x) => a + Number(x.price || 0), 0))
const visitPrice = computed(() => Number(svc.value?.price || 0) + partsPrice.value)
const visitName = computed(() => [svc.value?.name, ...chosenExtras.value.map((x) => x.name)].filter(Boolean).join(' + '))
const visitDue = computed(() => {
  const s = svc.value
  if (!s) return 0
  if (s.pay === 'full') return visitPrice.value
  if (s.pay === 'deposit') return Number(s.due_now || 0) // the server works out the exact deposit
  return 0
})
// What an add-on adds: "+30 min · +₪40".
const addsText = (x) => [x.minutes ? '+' + lengthText(x.minutes) : '', x.price && d.value.show_prices !== false ? '+' + money(x.price) : ''].filter(Boolean).join(' · ')
function togglePart(k) {
  parts.value = parts.value.includes(k) ? parts.value.filter((x) => x !== k) : [...parts.value, k]
  date.value = ''
  slot.value = null
  loadMonth()
}
/* Packages: a code pays for the session; buying one goes to the payment page (or the store's checkout). */
const packages = computed(() => (info.value?.packages || []).filter((p) => !fixedService.value || !p.services?.length || p.services.includes(fixedService.value)))
const pass = ref(null)
const passOpen = ref(false)
const passCode = ref('')
const passProblem = ref('')
async function checkPass() {
  passProblem.value = ''
  busy.value = true
  const res = await bookingApi.passCheck(passCode.value.trim(), svc.value.id, form.email, mode.value === 'link' ? invite.value.token : '')
  busy.value = false
  if (!res.ok) { passProblem.value = failText(res, t('We couldn\'t find a package with this code.')); return }
  pass.value = res.data
}
const buying = ref(null)
const buyForm = reactive({ name: '', email: '', phone: '' })
const startBuy = (p) => { buying.value = p; problem.value = ''; if (!buyForm.name) Object.assign(buyForm, { name: form.name, email: form.email, phone: form.phone }) }
async function buy() {
  busy.value = true
  problem.value = ''
  const res = await bookingApi.passStart({ package: buying.value.id, ...buyForm })
  if (!res.ok) { busy.value = false; problem.value = failText(res, t('Something went wrong. Please try again.')); return }
  // A store: the package's own product goes to the cart, then the checkout.
  if (res.data?.product_id) {
    try {
      const product = await fetchProductById(res.data.product_id)
      await cart.addBooking(product, { key: res.data.hold, hold: res.data.hold, when: res.data.name }, res.data.price)
      router.push('/checkout')
    } catch {
      problem.value = t('Something went wrong. Please try again.')
    }
  }
  busy.value = false
}
/* The waitlist */
const waitlistOn = computed(() => !!info.value?.waitlist?.on)
const wl = ref(null)
const wlDone = ref('')
function openWaitlist() {
  problem.value = ''
  wl.value = { date: date.value || todayYmd.value, start: '', taken: [], name: form.name, email: form.email, phone: form.phone, website: '' }
  loadTaken()
}
async function loadTaken() {
  if (!wl.value?.date) return
  const day = wl.value.date
  const res = await bookingApi.times(svc.value.id, day, day, seats.value, who.value, true, parts.value.join(','))
  if (wl.value?.date !== day) return
  wl.value.taken = res.ok ? (res.data?.days?.[day] || []).filter((s) => s.taken) : []
  if (!wl.value.taken.some((s) => s.start === wl.value.start)) wl.value.start = ''
}
async function joinWaitlist() {
  busy.value = true
  problem.value = ''
  let lang = ''
  try { lang = document.documentElement.lang || '' } catch { /* no document */ }
  const w = wl.value
  const res = await bookingApi.waitlist({ service: svc.value.id, staff: who.value, seats: seats.value, parts: parts.value, date: w.date, start: w.start, name: w.name, email: w.email, phone: w.phone, website: w.website, lang })
  busy.value = false
  if (!res.ok) {
    problem.value = failText(res, t('Something went wrong. Please try again.'))
    if (res.data?.code === 'bk_free' || res.data?.code === 'free') { date.value = w.date; loadMonth() }
    return
  }
  Object.assign(form, { name: w.name, email: w.email, phone: w.phone })
  wl.value = null
  wlDone.value = t('You\'re on the waitlist (number {n}). We emailed you, and we\'ll tell you when a place opens up.', { n: res.data?.position || 1 })
}
const paid = computed(() => !pass.value && !!svc.value && ['full', 'deposit'].includes(svc.value.pay) && svc.value.product_id > 0)
// Openly Bookings (phase 3): the platform takes this service's payment on its own payment page after Book.
const payOnline = computed(() => !pass.value && !paid.value && !!svc.value?.pay_online)
const stepNames = computed(() => {
  const s = []
  if (!fixedService.value) s.push({ key: 'service', label: t('Service') })
  s.push({ key: 'time', label: t('Day and time') }, { key: 'details', label: t('Your details') })
  if (paid.value || payOnline.value) s.push({ key: 'pay', label: t('Payment') })
  return s
})
const stepIndex = computed(() => Math.max(0, stepNames.value.findIndex((s) => s.key === step.value)) + (step.value === 'done' ? 99 : 0))

const money = (n) => moneyText(n, info.value?.currency, currentLocale())
const lengthText = (m) => (m < 60 ? t('{n} min', { n: m }) : m % 60 ? t('{h} h {m} min', { h: Math.floor(m / 60), m: m % 60 }) : tn('{n} hour', '{n} hours', m / 60))
function facts(s) {
  const parts = []
  if (d.value.show_length !== false) parts.push(lengthText(s.duration))
  if (d.value.show_prices !== false) {
    if (s.price) parts.push(money(s.price))
    else parts.push(t('Free'))
    if (s.pay === 'deposit') parts.push(t('{amount} deposit', { amount: money(s.due_now) }))
  }
  if (s.place?.text) parts.push(s.place.text)
  return parts.join(' · ')
}

/* The bookings this customer already has: signed in, or this browser holds their link (utils/booking-mine.js). */
const mine = ref([])
const askedMine = ref(false)
const askFirst = computed(() => mine.value.length > 0 && !askedMine.value && ['service', 'time'].includes(step.value))
const stillOn = (b) => ['confirmed', 'pending', 'requested'].includes(b?.status) && new Date(b.start).getTime() > Date.now()
function addMine(list) {
  const all = new Map([...mine.value, ...list.filter(stillOn)].map((b) => [b.id, b]))
  mine.value = [...all.values()].sort((a, b) => String(a.start).localeCompare(String(b.start))).slice(0, 5)
}
const mineLink = (b) => (b.key ? `/booking/${b.id}?k=${b.key}` : '/my-account/appointments')
const mineWhen = (b) => {
  const at = new Date(String(b.local || '').replace(' ', 'T'))
  return Number.isNaN(at.getTime()) ? '' : `${at.toLocaleDateString(currentLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}, ${b.local.slice(11, 16)}`
}
async function loadKnown() {
  const known = isEditorMode() ? [] : knownBookings()
  const found = await Promise.all(known.map(async ({ id, k }) => {
    const res = await bookingApi.manage(id, k)
    if (res.ok && stillOn(res.data)) return { ...res.data, key: k }
    // Over, cancelled, or a link that doesn't work any more: forgotten. No connection: kept for next time.
    if (res.ok || res.status === 404) dropBooking(id)
    return null
  }))
  addMine(found.filter(Boolean))
}
// A signed-in shopper of a store (Openly Bookings: My bookings keeps their links here, MyBookingsPage).
const { user: account } = useAccount()
onMounted(() => {
  if (BK || isEditorMode()) return
  watch(() => account.value?.id, async (id) => {
    if (!id) return
    const res = await bookingApi.mine()
    if (res.ok && Array.isArray(res.data?.bookings)) addMine(res.data.bookings)
  }, { immediate: true })
})

onMounted(async () => {
  mounted.value = true
  let pageLang = ''
  try { pageLang = document.documentElement.lang || '' } catch { /* no document */ }
  const [res] = await Promise.all([bookingApi.services(fixedService.value, pageLang), loadInvite(), loadKnown().catch(() => {})])
  info.value = res.ok ? res.data : null
  if (!res.ok) problem.value = failText(res, res.status === 0 || res.status >= 500 ? t('Something went wrong. Please try again.') : '')
  loading.value = false
  // Phase 6a: ?claim=<token> (the waitlist kept a time), ?pass=<code> (a package), ?date= (a waitlist day link).
  let q = null
  try { q = new URLSearchParams(location.search) } catch { /* no location */ }
  const code = q?.get('pass') || ''
  if (code) passCode.value = code.slice(0, 12)
  // Came to use a package or to take the time kept for them: a new booking is what they want.
  if (code || q?.get('claim')) askedMine.value = true
  if (q?.get('claim') && await claimTime(q.get('claim'))) { await nextTick(); quiet = false; return }
  if (list.value.length === 1) chooseService(list.value[0])
  else {
    // "Book again" (Openly Bookings' My bookings): /?service=<id> opens that service's times.
    let want = 0
    try { want = Number(new URLSearchParams(location.search).get('service')) || 0 } catch { /* no location */ }
    want ||= invite.value?.service || 0 // the service the owner chose for this link
    const again = want && list.value.find((s) => s.id === want)
    if (again) chooseService(again)
    // The booking page with its own service cards above: the form starts on the first service (the cards change it).
    else if (BK && document.querySelector('.bks')) chooseService(list.value[0])
  }
  await nextTick()
  quiet = false
})

/* ---------------- days and times ---------------- */
const pad = (n) => String(n).padStart(2, '0')
const month = ref('') // 'Y-m'
const days = ref({})
// The row of days: the next month's free days too when this month has few left (nextMonthLoaded = 'Y-m' or '').
const nextMonthLoaded = ref('')
const FEW_DAYS = 7
const loadingTimes = ref(false)
const date = ref('')
const slot = ref(null)
const seats = ref(1)
const todayYmd = computed(() => info.value?.today || '')
const canBack = computed(() => month.value > todayYmd.value.slice(0, 7))
// Who with: 0 = anyone (or a service without staff); the only person when there's one; the first when "anyone" isn't offered.
const who = ref(0)
function pickWho(id) {
  who.value = id
  date.value = ''
  slot.value = null
  loadMonth()
}
function chooseService(s) {
  who.value = s.staff?.length === 1 || (s.staff?.length > 1 && !s.anyone) ? s.staff[0].id : 0
  parts.value = []
  pass.value = null
  wl.value = null
  wlDone.value = ''
  svc.value = s
  step.value = 'time'
  // The page's service cards mark the one chosen here (Openly Bookings).
  try { window.dispatchEvent(new CustomEvent('openly:service-chosen', { detail: { id: s.id } })) } catch { /* no window */ }
  month.value = todayYmd.value.slice(0, 7)
  date.value = ''
  slot.value = null
  loadMonth()
}
function backToServices() {
  svc.value = null
  step.value = 'service'
  try { window.dispatchEvent(new CustomEvent('openly:service-chosen', { detail: { id: 0 } })) } catch { /* no window */ }
}
function shiftMonth(n) {
  const [y, m] = month.value.split('-').map(Number)
  const at = new Date(y, m - 1 + n, 1)
  month.value = `${at.getFullYear()}-${pad(at.getMonth() + 1)}`
  date.value = ''
  slot.value = null
  loadMonth()
}
let asked = 0
/* The waitlist link: the time kept for this person, their details filled in, straight to the form. */
async function claimTime(token) {
  const res = await bookingApi.claim(String(token).slice(0, 64))
  if (!res.ok) { problem.value = failText(res, t('This place isn\'t kept any more.')); return false }
  const c = res.data
  const s = (info.value?.services || []).find((x) => x.id === c.service)
  if (!s) return false
  chooseService(s)
  parts.value = Array.isArray(c.parts) ? c.parts : []
  who.value = c.staff_id || 0
  date.value = String(c.local || '').slice(0, 10)
  // After the date's own watcher (it clears the chosen time).
  await nextTick()
  slot.value ={ start: c.start, time: String(c.local || '').slice(11, 16) }
  seats.value = c.seats || 1
  Object.assign(form, { name: c.name || '', email: c.email || '', phone: c.phone || '' })
  mode.value = 'form'
  hold.value = { hold: c.hold, id: c.id, until: c.until, staff: c.staff }
  now.value = Date.now()
  clearInterval(ticker)
  ticker = setInterval(() => { now.value = Date.now() }, 1000)
  step.value = 'details'
  return true
}
async function loadMonth() {
  const [y, m] = month.value.split('-').map(Number)
  const last = new Date(y, m, 0).getDate()
  const from = `${month.value}-01` < todayYmd.value ? todayYmd.value : `${month.value}-01`
  const ask = ++asked
  loadingTimes.value = true
  const res = await bookingApi.times(svc.value.id, from, `${month.value}-${pad(last)}`, seats.value, who.value, grey.value, parts.value.join(','))
  if (ask !== asked) return
  days.value = res.ok ? (res.data?.days || {}) : {}
  nextMonthLoaded.value = ''
  if (!res.ok) problem.value = failText(res, t('We couldn\'t load the free times. Please try again.'))
  // Few free days left this month (and a row of days on some screen): next month's join the row.
  if (res.ok && daysLook.value !== 'calendar' && Object.keys(days.value).filter((k) => freeOn(k)).length < FEW_DAYS) {
    const at = new Date(y, m, 1)
    const next = `${at.getFullYear()}-${pad(at.getMonth() + 1)}`
    const nlast = new Date(at.getFullYear(), at.getMonth() + 1, 0).getDate()
    const more = await bookingApi.times(svc.value.id, `${next}-01`, `${next}-${pad(nlast)}`, seats.value, who.value, grey.value, parts.value.join(','))
    if (ask !== asked) return
    if (more.ok) {
      days.value = { ...days.value, ...(more.data?.days || {}) }
      nextMonthLoaded.value = next
    }
  }
  loadingTimes.value = false
  // A waitlist "day" link (?date=): that day, when it has free times.
  let want = ''
  try { want = new URLSearchParams(location.search).get('date') || '' } catch { /* no location */ }
  if (!date.value && want && freeOn(want)) date.value = want
  if (!date.value) date.value = Object.keys(days.value).find((k) => freeOn(k)) || ''
}
const weekStart = computed(() => Number(info.value?.week_start || 0))
const weekdays = computed(() => Array.from({ length: 7 }, (_, i) => new Date(2026, 10, 15 + ((i + weekStart.value) % 7)).toLocaleDateString(currentLocale(), { weekday: 'narrow' })))
const firstDow = computed(() => { const [y, m] = month.value.split('-').map(Number); return new Date(y, m - 1, 1).getDay() })
const lead = computed(() => (firstDow.value - weekStart.value + 7) % 7)
function cellsOf(ym) {
  if (!ym) return []
  const [y, m] = ym.split('-').map(Number)
  const n = new Date(y, m, 0).getDate()
  return Array.from({ length: n }, (_, i) => {
    const ymd = `${ym}-${pad(i + 1)}`
    const at = new Date(y, m - 1, i + 1, 12)
    return { ymd, n: i + 1, open: freeOn(ymd), past: ymd < todayYmd.value, wd: at.toLocaleDateString(currentLocale(), { weekday: 'short' }), label: at.toLocaleDateString(currentLocale(), { weekday: 'long', day: 'numeric', month: 'long' }) }
  })
}
const cells = computed(() => cellsOf(month.value))
const freeOn = (ymd) => !!days.value[ymd]?.some((s) => !s.taken)
const openCells = computed(() => cells.value.filter((c) => c.open))
// Phones: free days only, or (grey) every day from today with closed ones greyed.
// The next month's days follow (when loaded), with a small month name where it starts.
const stripCells = computed(() => {
  const keep = (list) => (grey.value ? list.filter((c) => !c.past) : list.filter((c) => c.open))
  const out = keep(cells.value)
  if (!nextMonthLoaded.value) return out
  const more = keep(cellsOf(nextMonthLoaded.value))
  if (more.length) {
    const [y, m] = nextMonthLoaded.value.split('-').map(Number)
    more[0] = { ...more[0], mark: new Date(y, m - 1, 1).toLocaleDateString(currentLocale(), { month: 'short' }) }
  }
  return out.concat(more)
})
const monthLabel = computed(() => { if (!month.value) return ''; const [y, m] = month.value.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString(currentLocale(), { month: 'long', year: 'numeric' }) })
const dateLabel = computed(() => (date.value ? new Date(`${date.value}T12:00:00`).toLocaleDateString(currentLocale(), { weekday: 'long', day: 'numeric', month: 'long' }) : t('Choose a day')))
const daySlots = computed(() => days.value[date.value] || [])
const groups = computed(() => {
  const hour = (s) => Number(s.time.slice(0, 2))
  return [
    { key: 'm', label: t('Morning'), slots: daySlots.value.filter((s) => hour(s) < 12) },
    { key: 'a', label: t('Afternoon'), slots: daySlots.value.filter((s) => hour(s) >= 12 && hour(s) < 17) },
    { key: 'e', label: t('Evening'), slots: daySlots.value.filter((s) => hour(s) >= 17) },
  ]
})
watch(date, () => { slot.value = null; problem.value = '' })
// Already choosing a time: the question never comes up in the middle.
watch(slot, (s) => { if (s) askedMine.value = true })
const zone = ref('')
onMounted(() => { zone.value = shopperZone() })
const zoneNote = computed(() => {
  const store = info.value?.tz || ''
  // A store with only an offset ("+00:00", no time zone set) gets no note.
  if (!store.includes('/') || !zone.value || zone.value === store) return ''
  const city = store.split('/').pop().replace(/_/g, ' ')
  return t('Times are in {zone} time.', { zone: city })
})
const yourTime = (iso) => new Date(iso).toLocaleTimeString(currentLocale(), { hour: '2-digit', minute: '2-digit' })
const chosenText = computed(() => {
  if (!slot.value) return ''
  const day = new Date(`${date.value}T12:00:00`).toLocaleDateString(currentLocale(), { weekday: 'short', day: 'numeric', month: 'short' })
  return zoneNote.value ? `${day}, ${slot.value.time} (${t('{time} your time', { time: yourTime(slot.value.start) })})` : `${day}, ${slot.value.time}`
})

/* ---------------- holding the time ---------------- */
const hold = ref(null)
const now = ref(Date.now())
let ticker = 0
const clock = computed(() => {
  if (!hold.value) return ''
  const left = Math.max(0, Math.floor((new Date(hold.value.until).getTime() - now.value) / 1000))
  return `${Math.floor(left / 60)}:${pad(left % 60)}`
})
watch(clock, (c) => {
  if (c === '0:00' && step.value === 'details') {
    hold.value = null
    step.value = 'time'
    problem.value = t('We couldn\'t keep that time any longer. Please pick it again.')
    loadMonth()
  }
})
async function takeTime() {
  if (!slot.value) return
  busy.value = true
  problem.value = ''
  const res = await bookingApi.hold(svc.value.id, slot.value.start, seats.value, who.value, parts.value)
  busy.value = false
  if (!res.ok) {
    problem.value = failText(res, t('That time was just taken. Please pick another one.'))
    loadMonth()
    return
  }
  hold.value = res.data
  now.value = Date.now()
  clearInterval(ticker)
  ticker = setInterval(() => { now.value = Date.now() }, 1000)
  step.value = 'details'
}
function backToTimes() {
  if (hold.value) bookingApi.release(hold.value.hold)
  hold.value = null
  step.value = 'time'
  loadMonth()
}
// Openly Bookings booking page (design round 2026-12-03): a service card's Book button picks it here.
function onPick(e) {
  const s = list.value.find((x) => x.id === Number(e?.detail?.id))
  if (!s) return
  e.preventDefault()
  chooseService(s)
  nextTick(() => {
    let smooth = true
    try { smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { /* old browser */ }
    toTop(smooth)
    clearTimeout(topCheck)
    topCheck = setTimeout(() => toTop(false), 900)
  })
}
if (typeof window !== 'undefined') {
  onMounted(() => window.addEventListener('openly:pick-service', onPick))
  onBeforeUnmount(() => window.removeEventListener('openly:pick-service', onPick))
}
onBeforeUnmount(() => {
  clearInterval(ticker)
  clearTimeout(topCheck)
  // Leaving before booking a free service: the time goes back at once (a paid one stays held for the checkout).
  if (hold.value && step.value === 'details') bookingApi.release(hold.value.hold)
})

/* ---------------- the form ---------------- */
const form = reactive({ name: '', email: '', phone: '', address: '', answers: {}, website: '', birthday: '', care_ok: false, news: false })
/* Details without typing them again (2026-12-11): people this phone remembers, or a personal link from the business.
   mode: form (the fields) | saved (a remembered person) | link (masked; the platform fills the real ones in). */
const mode = ref('form')
const people = ref([])
const person = ref(null)
const invite = ref(null)
const remember = ref(false)
const rememberable = ref(false)
const nameField = ref(null)
let editing = null
const focusName = () => nextTick(() => nameField.value?.focus?.())
function usePerson(p) {
  person.value = p
  Object.assign(form, { name: p.name, email: p.email, phone: p.phone, address: p.address || form.address })
  mode.value = 'saved'
  problem.value = ''
}
function emptyForm(keep = {}) {
  editing = null
  remember.value = false
  Object.assign(form, { name: '', email: '', phone: '', address: '', birthday: '', news: false, care_ok: false, ...keep })
  mode.value = 'form'
  focusName()
}
function editPerson() { editing = person.value; remember.value = true; mode.value = 'form'; focusName() }
// Often a child or a partner: the phone and email stay, the name doesn't.
const someoneElse = () => emptyForm({ email: form.email, phone: form.phone, address: form.address })
function forgetPerson() {
  dropBooking()
  people.value = dropPerson(people.value, person.value)
  if (people.value.length) usePerson(people.value[0])
  else emptyForm()
}
function otherDetails() {
  invite.value = null
  try { sessionStorage.removeItem('openly_invite') } catch { /* no storage */ }
  if (people.value.length) usePerson(people.value[0])
  else emptyForm()
}
function keepPerson() {
  if (mode.value === 'saved') people.value = savePerson(people.value, form, person.value)
  else if (mode.value === 'form' && remember.value) people.value = savePerson(people.value, form, editing)
  else if (mode.value === 'form' && editing) people.value = dropPerson(people.value, editing) // unticked while changing them
  editing = null
}
onMounted(() => {
  rememberable.value = canRemember()
  people.value = loadPeople()
  if (people.value.length && mode.value === 'form' && !form.name) usePerson(people.value[0])
})
/** /?c=<token>: the business sent this customer their own link. It leaves the address bar (and any tracker's page address) at once. */
async function loadInvite() {
  if (!BK) return
  let token = ''
  try {
    const url = new URL(location.href)
    token = url.searchParams.get('c') || ''
    if (token) {
      url.searchParams.delete('c')
      history.replaceState(history.state, '', url.pathname + url.search + url.hash)
    } else token = sessionStorage.getItem('openly_invite') || ''
  } catch { /* no location or storage */ }
  if (!/^[0-9a-z]{1,11}\.[A-Za-z0-9]{11}$/.test(token)) return
  const res = await bookingApi.prefill(token)
  // Expired or turned off: the form opens as usual.
  if (!res.ok || !res.data?.has?.name) { try { sessionStorage.removeItem('openly_invite') } catch { /* no storage */ } return }
  try { sessionStorage.setItem('openly_invite', token) } catch { /* no storage */ }
  invite.value = { ...res.data, token }
  Object.assign(form, { name: '', email: '', phone: '' })
  person.value = null
  mode.value = 'link'
}
// Phase 6b: the service's form, when booking asks for it (the answer says bk_form_needed with its questions).
const needForm = ref(null)
const formAnswers = ref(null)
const formProblem = ref('')
function signAndBook(f) { formAnswers.value = f; submit() }
watch(() => [svc.value?.id, slot.value?.start], () => { needForm.value = null; formAnswers.value = null; formProblem.value = '' })
// A refusal that carries the form: show it (or its own problem when the form was sent). Only a refusal with the
// form's questions counts: a booking that went through also answers `form` ({ name, when, signed_id }) when its
// service asks one before the visit (owner test round 1, 2026-12-02: that drew blank inputs, one per key).
function formAsked(res) {
  if (res?.ok || !Array.isArray(res?.data?.form?.fields)) return false
  if (needForm.value && formAnswers.value) formProblem.value = failText(res, t('Something went wrong. Please try again.'))
  needForm.value = res.data.form
  return true
}
const done = ref(null)
const doneText = computed(() => String(d.value.done_text || info.value?.confirm_text || '').trim())
const manageLink = computed(() => (done.value?.id && done.value?.key ? `/booking/${done.value.id}?k=${done.value.key}` : ''))
// A form to sign before the visit (not signed yet): straight to it on the booking's page.
const formLink = computed(() => (manageLink.value && done.value?.form?.name && done.value.form.when !== 'booking' && !done.value.form.signed_id ? manageLink.value + '&form=1' : ''))
// A saved detail the business's form refuses (an old phone, a missing email): its field opens.
function showWrong(res) {
  if (mode.value === 'saved' && /(^|_)(name|email|phone)$/.test(String(res.data?.code || ''))) editPerson()
}
async function submit() {
  busy.value = true
  problem.value = ''
  let lang = ''
  try { lang = document.documentElement.lang || '' } catch { /* no document */ }
  formProblem.value = ''
  const payload = { ...(mode.value === 'link' ? { invite: invite.value.token } : {}), name: form.name, email: form.email, phone: form.phone, address: form.address, answers: form.answers, website: form.website, lang, tz: zone.value, ...(pass.value ? { pass: passCode.value.trim() } : {}), ...(form.birthday ? { birthday: form.birthday } : {}), ...(form.care_ok ? { care_ok: true } : {}), ...(form.news ? { news: true } : {}), ...(formAnswers.value ? { form: formAnswers.value } : {}) }
  if (!paid.value) {
    const res = await bookingApi.book(hold.value.hold, payload, keepPerson)
    busy.value = false
    // Openly Bookings before online payments (plans/bookings-api.md): a paid service can't be booked here yet.
    if (res.data?.code === 'bk_pay_later') { problem.value = failText(res, t('Paying online for this service isn\'t open yet. Please contact us to book it.')); return }
    if (formAsked(res)) return
    // Missed bookings: online booking is closed for them (or needs a payment this place can't take): the message says whom to contact.
    if (/noshow/.test(String(res.data?.code || ''))) { problem.value = failText(res, t('Please contact us to book.')); return }
    if (!res.ok) { problem.value = failText(res, t('Something went wrong. Please try again.')); showWrong(res); if (res.status === 410 || res.status === 409) backToTimes(); return }
    const keep = mode.value === 'saved' || remember.value // before keepPerson(), which ends an edit
    keepPerson()
    if (res.data?.id && res.data?.key) noteBooking(res.data.id, res.data.key, keep)
    done.value = res.data
    hold.value = null
    clearInterval(ticker)
    step.value = 'done'
    return
  }
  const saved = await bookingApi.details(hold.value.hold, payload)
  if (!saved.ok && formAsked(saved)) { busy.value = false; return }
  if (!saved.ok) { busy.value = false; problem.value = failText(saved, t('Something went wrong. Please try again.')); showWrong(saved); if (saved.status === 410) backToTimes(); return }
  keepPerson()
  try {
    const product = await fetchProductById(svc.value.product_id)
    await cart.addBooking(product, { key: hold.value.hold, hold: hold.value.hold, when: chosenText.value }, visitDue.value * seats.value)
    hold.value = null
    clearInterval(ticker)
    router.push('/checkout')
  } catch {
    problem.value = t('Something went wrong. Please try again.')
  }
  busy.value = false
}
function again() {
  done.value = null
  slot.value = null
  Object.assign(form, { answers: {} })
  needForm.value = null
  formAnswers.value = null
  if (mode.value === 'form' && people.value.length) usePerson(people.value[0])
  if (fixedService.value || list.value.length === 1) { step.value = 'time'; loadMonth() } else backToServices()
}
</script>

<style scoped>
.qbk { display: grid; gap: 16px; --qbk-accent: var(--q-secondary); --qbk-card: transparent; --qbk-line: rgba(127, 127, 127, .28); }
.qbk__title { font-size: 1.6em; font-weight: 600; }
.qbk__policy { border: 1px solid var(--qbk-line); border-radius: 12px; padding: 10px 12px; font-size: .9em; }
.qbk__policy ul { margin: 6px 0 0; padding-inline-start: 18px; display: grid; gap: 4px; }
.qbk__card { background: var(--qbk-card); border: 1px solid var(--qbk-line); border-radius: 14px; padding: 16px; min-width: 0; }
.qbk__loading { display: grid; gap: 10px; }
.qbk__loading span { height: 14px; border-radius: 7px; background: var(--qbk-line); opacity: .5; }
.qbk__loading span:nth-child(2) { width: 70%; }
.qbk__loading span:nth-child(3) { width: 40%; }
.qbk__closed { text-align: center; opacity: .8; }
.qbk__steps { display: flex; flex-wrap: wrap; gap: 6px; list-style: none; margin: 0; padding: 0; font-size: .85em; }
.qbk__steps li { border: 1px solid var(--qbk-line); border-radius: 99px; padding: 3px 12px; opacity: .65; }
.qbk__steps li.done { opacity: 1; }
.qbk__steps li.on { background: var(--qbk-accent); border-color: var(--qbk-accent); color: var(--qbk-on, #fff); opacity: 1; }
.qbk__services { display: grid; gap: 10px; }
.qbk__svc { display: flex; align-items: center; gap: 14px; width: 100%; text-align: start; cursor: pointer; font: inherit; color: inherit; }
.qbk__svc:hover { border-color: var(--qbk-accent); }
.qbk__svc-text { flex: 1; display: grid; gap: 3px; min-width: 0; }
.qbk__svc-text small, .qbk__sum small { opacity: .7; }
.qbk__desc { white-space: pre-line; opacity: .85; }
.qbk__go { font-size: 1.4em; opacity: .5; }
.qbk__pic { width: 56px; height: 56px; border-radius: 12px; background: var(--qbk-line) center / cover no-repeat; flex: none; }
.qbk__grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 16px; align-items: start; }
.qbk--stack .qbk__grid { grid-template-columns: minmax(0, 1fr); }
.qbk__sum { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
.qbk__sum > div { flex: 1; display: grid; min-width: 0; }
.qbk__link { background: none; border: 0; padding: 0; color: var(--qbk-accent); text-decoration: underline; cursor: pointer; font: inherit; }
.qbk__mine { display: grid; gap: 12px; max-width: 560px; }
.qbk__mrow { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; border: 1px solid var(--qbk-line); border-radius: 12px; padding: 12px 14px; }
.qbk__mrow .qbk__metext { flex: 1 1 180px; }
.qbk__mrow small { opacity: .75; }
.qbk__mine .qbk__mgo { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; padding: 0 20px; border: 0; border-radius: 10px; background: var(--qbk-accent); color: var(--qbk-on, #fff); font-weight: 600; text-decoration: none; }
.qbk__mine .qbk__note { margin: 0; }
.qbk__another { justify-self: start; min-height: 44px; }
.qbk__mon-h { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.qbk__arrow { width: 32px; height: 32px; border-radius: 8px; border: 1px solid var(--qbk-line); background: transparent; color: inherit; cursor: pointer; font-size: 1.1em; }
.qbk__arrow:disabled { opacity: .3; cursor: default; }
.qbk__days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; text-align: center; }
.qbk__wd { font-size: .75em; opacity: .6; padding: 4px 0; }
.qbk__day { aspect-ratio: 1; max-width: 100%; border: 0; border-radius: 10px; background: transparent; color: inherit; font: inherit; font-variant-numeric: tabular-nums; opacity: .35; }
.qbk__day.open { opacity: 1; font-weight: 600; background: color-mix(in srgb, var(--qbk-accent) 12%, transparent); cursor: pointer; }
.qbk__day.on { background: var(--qbk-accent); color: var(--qbk-on, #fff); }
.qbk__strip { display: none; gap: 6px; overflow-x: auto; padding-bottom: 4px; scrollbar-width: none; }
.qbk__sday { flex: none; width: 54px; border: 1px solid var(--qbk-line); background: transparent; color: inherit; border-radius: 12px; padding: 6px 0; display: grid; font: inherit; cursor: pointer; }
.qbk__sday b { font-size: 1.15em; font-variant-numeric: tabular-nums; }
.qbk__sday small { font-size: .7em; opacity: .7; }
.qbk__sday.on { background: var(--qbk-accent); border-color: var(--qbk-accent); color: var(--qbk-on, #fff); }
.qbk__day.shut, .qbk__sday.shut, .qbk__time.shut { background: var(--qbk-shut, color-mix(in srgb, currentColor 9%, transparent)); border-color: transparent; opacity: .5; cursor: not-allowed; }
.qbk__time.shut { text-decoration: line-through; }
.qbk__note { font-size: .85em; opacity: .75; margin: 10px 0 0; }
.qbk__dayname { display: block; margin-bottom: 4px; font-size: 1.05em; }
.qbk__part { font-size: .72em; letter-spacing: .06em; text-transform: uppercase; opacity: .6; margin: 12px 0 6px; font-weight: 600; }
.qbk__times { display: grid; grid-template-columns: repeat(auto-fill, minmax(78px, 1fr)); gap: 6px; }
.qbk__time { min-height: 44px; border: 1px solid var(--qbk-line); background: transparent; color: inherit; border-radius: 10px; padding: 8px 4px; font: inherit; font-variant-numeric: tabular-nums; cursor: pointer; display: grid; }
.qbk__time small { font-size: .68em; opacity: .7; }
.qbk__time.on { background: var(--qbk-accent); border-color: var(--qbk-accent); color: var(--qbk-on, #fff); }
.qbk__time.on small { opacity: 1; }
.qbk__seats { display: flex; align-items: center; gap: 10px; margin-top: 12px; }
.qbk__staff { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 14px; }
.qbk__who { display: inline-flex; align-items: center; gap: 8px; border: 1px solid var(--qbk-line); background: transparent; color: inherit; border-radius: 99px; padding: 4px 14px 4px 4px; font: inherit; font-size: .9em; cursor: pointer; }
[dir="rtl"] .qbk__who { padding: 4px 4px 4px 14px; }
.qbk__who.on { border-color: var(--qbk-accent); background: color-mix(in srgb, var(--qbk-accent) 12%, transparent); }
.qbk__face { width: 28px; height: 28px; border-radius: 50%; background: var(--qbk-line) center / cover no-repeat; display: grid; place-items: center; font-style: normal; font-size: .8em; font-weight: 700; }
.qbk__with { margin: 0 0 12px; }
.qbk__select { border: 1px solid var(--qbk-line); border-radius: 8px; padding: 6px 10px; background: transparent; color: inherit; font: inherit; min-width: 0; max-width: 100%; text-overflow: ellipsis; }
.qbk__formlink { display: block; box-sizing: border-box; text-align: center; text-decoration: none; }
.qbk__cta { margin-top: 14px; width: 100%; border: 0; border-radius: 12px; padding: 12px 18px; background: var(--qbk-accent); color: var(--qbk-on, #fff); font: inherit; font-weight: 600; cursor: pointer; }
.qbk__cta:disabled { opacity: .5; cursor: default; }
/* Phones: once a time is picked, Continue stays at the bottom of the screen (it sat under a long list of times). */
@media (max-width: 599px) { .qbk__cta--stick { position: sticky; bottom: calc(10px + env(safe-area-inset-bottom, 0px)); z-index: 3; box-shadow: 0 6px 20px rgba(0, 0, 0, .18); } }
.qbk__problem { color: var(--q-negative, #c10015); margin: 10px 0 0; font-size: .9em; }
/* 2026-12-06 (nhnails, phone): a long add-on name made the native select as wide as its longest option and the
   details step scrolled sideways inside the popup. Grid columns and fields may shrink; long lines wrap. */
.qbk__form { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; max-width: 560px; min-width: 0; }
.qbk__form > * { min-width: 0; max-width: 100%; }
.qbk__hold { display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: center; border-radius: 10px; padding: 10px 12px; background: color-mix(in srgb, var(--qbk-accent) 10%, transparent); font-size: .9em; }
.qbk__hold > span { flex: 1; min-width: min(160px, 100%); overflow-wrap: anywhere; }
.qbk__clock { font-variant-numeric: tabular-nums; }
.qbk__ltr :deep(input) { direction: ltr; text-align: start; unicode-bidi: plaintext; }
.qbk__q { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; }
.qbk__check { display: flex; gap: 8px; align-items: center; }
.qbk__me { display: flex; align-items: center; gap: 12px; border: 1px solid var(--qbk-line); border-radius: 12px; padding: 10px 12px; text-align: start; }
.qbk__me .qbk__face { flex: none; }
.qbk__metext { flex: 1; min-width: 0; display: grid; overflow-wrap: anywhere; }
.qbk__metext bdi { display: inline-block; }
.qbk__people { display: grid; gap: 8px; }
.qbk__person { width: 100%; min-height: 52px; background: transparent; color: inherit; font: inherit; cursor: pointer; }
.qbk__person.on { border-color: var(--qbk-accent); box-shadow: inset 0 0 0 1px var(--qbk-accent); background: color-mix(in srgb, var(--qbk-accent) 10%, transparent); }
.qbk__melinks { display: flex; flex-wrap: wrap; gap: 4px 18px; font-size: .92em; }
.qbk__melinks .qbk__link, .qbk__me .qbk__link, .qbk__back { min-height: 32px; }
.qbk__back { justify-self: start; }
.qbk__hp { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; overflow: hidden; clip: rect(0 0 0 0); clip-path: inset(50%); border: 0; padding: 0; margin: -1px; }
.qbk__total { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px 12px; border-top: 1px solid var(--qbk-line); padding-top: 12px; }
.qbk__total > * { min-width: 0; overflow-wrap: anywhere; }
.qbk__done { text-align: center; display: grid; gap: 8px; justify-items: center; max-width: 560px; }
.qbk__done p { margin: 0; }
.qbk__tick { width: 52px; height: 52px; border-radius: 50%; background: var(--qbk-accent); color: var(--qbk-on, #fff); display: grid; place-items: center; font-size: 1.6em; }
.qbk__done-h { font-size: 1.3em; }
.qbk__adds { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: center; font-size: .9em; }
.qbk__adds a { border: 1px solid var(--qbk-line); border-radius: 8px; padding: 6px 12px; color: inherit; text-decoration: none; font-weight: 600; }
.qbk__skel { display: block; background: var(--qbk-line); border-color: transparent; opacity: .45; animation: qbk-pulse 1.2s ease-in-out infinite alternate; cursor: default; }
.qbk__sday.qbk__skel { height: 52px; }
.qbk__time.qbk__skel { height: 44px; }
.qbk__skel-line { height: 18px; width: 55%; border-radius: 6px; margin: 2px 0 8px; }
.qbk__skel-part { height: 10px; width: 70px; border-radius: 5px; margin: 14px 0 8px; }
@keyframes qbk-pulse { to { opacity: .2; } }
@media (prefers-reduced-motion: reduce) { .qbk__skel { animation: none; } }
.qbk__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; margin: -1px; }
.qbk__smark { flex: none; align-self: center; font-size: .72em; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; opacity: .7; padding: 0 2px; }
.qbk__snext { border-style: dashed; }
.qbk__subh { margin: 10px 0 0; font-size: 1.05em; }
.qbk__pkg { display: grid; gap: 10px; }
.qbk__pkg-row { display: flex; gap: 12px; align-items: center; }
.qbk__mini { flex: none; border: 1px solid var(--qbk-accent); background: transparent; color: inherit; border-radius: 10px; padding: 8px 14px; font: inherit; font-weight: 600; cursor: pointer; }
.qbk__mini:disabled { opacity: .5; cursor: default; }
.qbk__buy { max-width: none; }
/* Add-ons: their own part, each one a row with a check, the name and what it adds (time, price). */
.qbk__extras { display: grid; gap: 8px; margin: 0 0 16px; padding-bottom: 16px; border-bottom: 1px solid var(--qbk-line); }
.qbk__xh { font-size: 1em; font-weight: 600; }
.qbk__xlist { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 210px), 1fr)); gap: 8px; }
.qbk__extra { display: flex; align-items: center; gap: 12px; min-height: 56px; text-align: start; border: 1.5px solid var(--qbk-line); background: transparent; color: inherit; border-radius: 12px; padding: 8px 12px; font: inherit; cursor: pointer; transition: border-color .15s ease, background-color .15s ease; }
.qbk__extra:hover { border-color: color-mix(in srgb, var(--qbk-accent) 60%, var(--qbk-line)); }
.qbk__extra:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
.qbk__xcheck { flex: none; width: 26px; height: 26px; border-radius: 50%; border: 1.5px solid color-mix(in srgb, currentColor 40%, transparent); display: grid; place-items: center; }
.qbk__xcheck svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
.qbk__xtext { display: grid; gap: 1px; min-width: 0; }
.qbk__xtext b { font-weight: 600; font-size: .95em; line-height: 1.3; }
.qbk__xtext small { font-size: .82em; opacity: .78; font-variant-numeric: tabular-nums; }
.qbk__extra.on { border-color: var(--qbk-accent); background: color-mix(in srgb, var(--qbk-accent) 10%, transparent); }
.qbk__extra.on .qbk__xcheck { background: var(--qbk-accent); border-color: var(--qbk-accent); color: var(--qbk-on, #fff); }
.qbk__wl-open { display: block; margin: 12px auto 0; }
.qbk__wl { margin-top: 14px; border-top: 1px solid var(--qbk-line); padding-top: 14px; }
.qbk__wl-done { text-align: center; }
.qbk__passbox { display: grid; gap: 6px; }
.qbk__passrow { display: flex; gap: 8px; align-items: center; }
.qbk__passin { flex: 1; min-width: 0; }
.qbk__passok { margin: 0; font-size: .9em; }
.qbk__snext b { font-size: 1.3em; line-height: 1; }
@media (max-width: 700px) {
  .qbk__grid { grid-template-columns: minmax(0, 1fr); }
  .qbk--days-auto .qbk__mon { display: none; }
  .qbk--days-auto .qbk__strip { display: flex; }
}
/* Openly Bookings' booking page (prototype bookings-proto-v2): the block is one card; steps as bars, the chosen
   service on a soft line, faces for who with, seven days a row, times in groups, a full-width Continue. */
.qbk--bk { background: var(--qbk-card-bk, color-mix(in srgb, var(--q-text, currentColor) 3%, var(--q-primary, #fff))); border: 1px solid var(--qbk-line); border-radius: 24px; padding: 18px; gap: 14px; box-shadow: 0 18px 40px -28px rgb(0 0 0 / .35); }
.qbk--bk .qbk__title { font-family: var(--qf-headings, inherit); font-size: calc(1.6rem * var(--bk-hs, 1)); line-height: 1.1; }
.qbk--bk .qbk__card { background: transparent; border: 0; border-radius: 0; padding: 0; }
.qbk--bk .qbk__grid { grid-template-columns: minmax(0, 1fr); gap: 4px; }
.qbk--bk .qbk__svc, .qbk--bk .qbk__pkg { border: 1px solid var(--qbk-line); border-radius: 16px; padding: 12px 14px; min-height: 60px; }
.qbk--bk .qbk__svc:hover { border-color: var(--qbk-accent); }
.qbk--bk .qbk__steps { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 6px; font-size: .78rem; }
.qbk--bk .qbk__steps li { border: 0; border-radius: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; opacity: .6; background: none; color: inherit; }
.qbk--bk .qbk__steps li::before { content: ""; height: 4px; border-radius: 2px; background: var(--qbk-line); }
.qbk--bk .qbk__steps li.done::before, .qbk--bk .qbk__steps li.on::before { background: var(--qbk-accent); }
.qbk--bk .qbk__steps li.on { background: none; color: inherit; font-weight: 600; opacity: 1; }
.qbk--bk .qbk__sum { padding: 10px 12px; border-radius: 12px; background: var(--q-accent, color-mix(in srgb, var(--qbk-accent) 10%, transparent)); font-size: .92em; }
.qbk--bk .qbk__sum b { font-weight: 600; }
.qbk--bk .qbk__sum .qbk__link { text-decoration: none; font-weight: 600; font-size: .9em; color: inherit; }
.qbk__sumtick { flex: none; width: 24px; height: 24px; border-radius: 50%; background: var(--qbk-accent); color: var(--qbk-on, #fff); display: grid; place-items: center; }
.qbk__sumtick svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; }
.qbk__h3 { display: block; font-size: .95em; font-weight: 600; margin: 4px 0 8px; }
.qbk--bk .qbk__staff { flex-wrap: nowrap; overflow-x: auto; gap: 10px; scrollbar-width: none; }
.qbk--bk .qbk__who, [dir="rtl"] .qbk--bk .qbk__who { flex: none; width: 64px; flex-direction: column; gap: 4px; border: 0; border-radius: 0; padding: 2px 0; background: none; font-size: .8rem; opacity: .75; text-align: center; }
.qbk--bk .qbk__who span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.qbk--bk .qbk__face { width: 50px; height: 50px; font-size: 1rem; background-color: color-mix(in srgb, var(--qbk-accent) 22%, var(--q-primary, #fff)); }
.qbk--bk .qbk__who.on { opacity: 1; font-weight: 600; background: none; }
.qbk--bk .qbk__who.on .qbk__face { box-shadow: 0 0 0 2px var(--q-primary, #fff), 0 0 0 4px var(--qbk-accent); }
.qbk--bk .qbk__sday { width: calc((100% - 36px) / 7); min-width: 44px; padding: 6px 0; border-radius: 12px; }
.qbk--bk .qbk__sday.on { background: var(--q-text, currentColor); border-color: var(--q-text, currentColor); color: var(--q-primary, #fff); }
.qbk--bk .qbk__part { text-transform: none; letter-spacing: 0; font-weight: 500; font-size: .8em; opacity: .7; margin: 12px 0 6px; }
.qbk--bk .qbk__times { display: flex; flex-wrap: wrap; gap: 7px; }
.qbk--bk .qbk__time { min-width: 64px; min-height: 42px; direction: ltr; }
.qbk--bk .qbk__cta { min-height: 52px; border-radius: 999px; font-size: 1rem; }
.qbk--bk .qbk__extras { margin-top: 2px; }
.qbk__fine { display: flex; gap: 8px; align-items: flex-start; margin: 10px 0 0; font-size: .8em; opacity: .72; line-height: 1.45; }
.qbk__fine svg { flex: none; width: 16px; height: 16px; margin-top: 1px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linejoin: round; }
.qbk--bk .qbk__form { max-width: none; }
/* "Days": always a month calendar, or always a row of days (owner, 2026-11-26). */
.qbk--days-row .qbk__mon { display: none; }
.qbk--days-row .qbk__strip { display: flex; }
</style>
